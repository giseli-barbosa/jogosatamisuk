// scripts/smoke.mjs
import { io } from "socket.io-client";

const BASE = process.env.BASE_URL ?? "http://127.0.0.1:3006";
const ADMIN_NAME = process.env.ADMIN_NAME ?? "Admin";
const ADMIN_PIN = process.env.ADMIN_PIN ?? "123456";
const TIMEOUT_MS = 8000;

function assert(condition, message) {
  if (!condition) {
    throw new Error(message);
  }
}

function extractCookie(response) {
  let headerValue = "";
  if (typeof response.headers.getSetCookie === "function") {
    const all = response.headers.getSetCookie();
    headerValue = all.length > 0 ? all[0] : "";
  } else {
    headerValue = response.headers.get("set-cookie") ?? "";
  }
  if (!headerValue) return "";
  return headerValue.split(";")[0];
}

async function postJson(path, body, cookie) {
  const headers = { "content-type": "application/json", accept: "application/json" };
  if (cookie) headers.cookie = cookie;
  const response = await fetch(BASE + path, {
    method: "POST",
    headers,
    body: JSON.stringify(body),
  });
  const payload = await response.json().catch(() => null);
  return { status: response.status, payload, cookie: extractCookie(response) };
}

async function getJson(path, cookie) {
  const headers = { accept: "application/json" };
  if (cookie) headers.cookie = cookie;
  const response = await fetch(BASE + path, { method: "GET", headers });
  const payload = await response.json().catch(() => null);
  return { status: response.status, payload };
}

function connectSocket(cookie) {
  return io(BASE, {
    path: "/socket.io",
    transports: ["websocket"],
    extraHeaders: { cookie },
    forceNew: true,
  });
}

function waitForConnect(socket) {
  return new Promise((resolve, reject) => {
    const timer = setTimeout(() => reject(new Error("timeout ao conectar socket")), TIMEOUT_MS);
    socket.once("connect", () => {
      clearTimeout(timer);
      resolve(true);
    });
    socket.once("connect_error", (error) => {
      clearTimeout(timer);
      reject(error);
    });
  });
}

function emitWithAck(socket, event, payload) {
  return new Promise((resolve, reject) => {
    const timer = setTimeout(() => reject(new Error("timeout no ack de " + event)), TIMEOUT_MS);
    socket.emit(event, payload, (ack) => {
      clearTimeout(timer);
      resolve(ack);
    });
  });
}

function waitForEvent(socket, event, predicate, timeoutMs = TIMEOUT_MS) {
  return new Promise((resolve, reject) => {
    const timer = setTimeout(() => {
      socket.off(event, handler);
      reject(new Error("timeout esperando " + event));
    }, timeoutMs);
    function handler(data) {
      if (!predicate || predicate(data)) {
        clearTimeout(timer);
        socket.off(event, handler);
        resolve(data);
      }
    }
    socket.on(event, handler);
  });
}

async function main() {
  console.log("[smoke] backend:", BASE);

  const health = await getJson("/healthz");
  assert(health.status === 200 && health.payload && health.payload.ok === true, "healthz falhou");
  console.log("[smoke] PASS healthz");

  const login = await postJson("/api/auth/login", { displayName: ADMIN_NAME, pin: ADMIN_PIN });
  assert(login.status === 200 && login.payload.ok === true, "login do admin falhou");
  const adminCookie = login.cookie;
  assert(adminCookie.length > 0, "cookie de sessão do admin ausente");
  console.log("[smoke] PASS login admin");

  const me = await getJson("/api/auth/me", adminCookie);
  assert(me.status === 200 && me.payload.ok === true, "auth/me falhou");
  console.log("[smoke] PASS auth/me");

  const invite = await postJson(
    "/api/admin/invites",
    { label: "smoke", maxUses: 2, hours: 1 },
    adminCookie
  );
  assert(invite.status === 200 && invite.payload.ok === true, "criar convite falhou");
  const inviteToken = invite.payload.data.invite.token;
  assert(typeof inviteToken === "string" && inviteToken.length >= 10, "token de convite inválido");
  console.log("[smoke] PASS criar convite");

  const brunoName = "Bruno" + String(Date.now() % 1000000);
  const password = "smoke-" + String(Date.now());
  const redeem = await postJson("/api/auth/redeem", {
    token: inviteToken,
    displayName: brunoName,
    email: brunoName.toLowerCase() + "@example.com",
    password,
    avatarId: "pawn-02",
  });
  assert(redeem.status === 200 && redeem.payload.ok === true, "resgate de convite falhou");
  let brunoCookie = redeem.cookie;
  if (redeem.payload.data.confirmEmail) {
    const blocked = await postJson("/api/auth/login", { identifier: brunoName, password });
    assert(blocked.payload.error?.code === "EMAIL_UNVERIFIED", "conta sem e-mail confirmado conseguiu entrar");
    const id = redeem.payload.data.user.id;
    const released = await postJson("/api/admin/users/" + id + "/release", {}, adminCookie);
    assert(released.status === 200, "liberar a conta pelo painel falhou");
    brunoCookie = (await postJson("/api/auth/login", { identifier: brunoName, password })).cookie;
  }
  assert(brunoCookie.length > 0, "cookie de sessão do Bruno ausente");
  console.log("[smoke] PASS resgate de convite");

  const adminSocket = connectSocket(adminCookie);
  const brunoSocket = connectSocket(brunoCookie);
  await waitForConnect(adminSocket);
  await waitForConnect(brunoSocket);
  console.log("[smoke] PASS sockets conectados");

  const created = await emitWithAck(adminSocket, "room:create", {
    gameSlug: "memoria",
    maxPlayers: 4,
    themeId: "feltro",
  });
  assert(created.ok === true, "room:create falhou");
  const roomCode = created.data.room.code;
  assert(typeof roomCode === "string" && roomCode.length === 6, "código de sala inválido");
  console.log("[smoke] PASS criar sala:", roomCode);

  const joined = await emitWithAck(brunoSocket, "room:join", { roomCode });
  assert(joined.ok === true, "room:join falhou");
  console.log("[smoke] PASS entrar na sala");

  const readyAdmin = await emitWithAck(adminSocket, "lobby:ready", { ready: true });
  assert(readyAdmin.ok === true, "ready do admin falhou");
  const readyBruno = await emitWithAck(brunoSocket, "lobby:ready", { ready: true });
  assert(readyBruno.ok === true, "ready do Bruno falhou");
  console.log("[smoke] PASS prontidão");

  const themeSeen = waitForEvent(brunoSocket, "theme:changed", (data) => data.themeId === "neon");
  const themeAck = await emitWithAck(adminSocket, "lobby:theme", { themeId: "neon" });
  assert(themeAck.ok === true, "lobby:theme falhou");
  const themeEvent = await themeSeen;
  assert(themeEvent.themeId === "neon", "theme:changed não recebido");
  console.log("[smoke] PASS tema por sala");

  const watchAck = await emitWithAck(brunoSocket, "room:watch", {});
  assert(watchAck.ok === true, "room:watch falhou");
  console.log("[smoke] PASS espectador");

  const adminSeesReaction = waitForEvent(adminSocket, "reaction:new", (data) => data.reactionId === "clap");
  const reactionAck = await emitWithAck(brunoSocket, "reaction:send", { reactionId: "clap" });
  assert(reactionAck.ok === true, "reaction:send falhou");
  await adminSeesReaction;
  console.log("[smoke] PASS reação de espectador");

  const sitAck = await emitWithAck(brunoSocket, "room:sit", {});
  assert(sitAck.ok === true, "room:sit falhou");
  console.log("[smoke] PASS sentar novamente");

  // Quem volta a sentar entra como "não pronto". A pausa evita o limite de ações por segundo.
  await new Promise((resolve) => setTimeout(resolve, 1000));
  const readyAgain = await emitWithAck(brunoSocket, "lobby:ready", { ready: true });
  assert(readyAgain.ok === true, "ready após sentar falhou");

  const gameStarted = waitForEvent(brunoSocket, "game:started");
  const startAck = await emitWithAck(adminSocket, "game:start", {});
  assert(startAck.ok === true && typeof startAck.data.matchId === "string", "game:start falhou");
  await gameStarted;
  console.log("[smoke] PASS iniciar partida");

  const endAck = await emitWithAck(adminSocket, "match:end", {});
  assert(endAck.ok === true, "match:end falhou");
  console.log("[smoke] PASS encerrar partida");

  await emitWithAck(adminSocket, "room:leave", {});
  await emitWithAck(brunoSocket, "room:leave", {});
  adminSocket.disconnect();
  brunoSocket.disconnect();

  console.log("SMOKE OK");
}

main().catch((error) => {
  console.error("SMOKE FALHOU:", error && error.message ? error.message : error);
  process.exit(1);
});