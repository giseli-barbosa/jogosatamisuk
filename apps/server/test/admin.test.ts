import { after, before, test } from "node:test";
import assert from "node:assert/strict";
import { ADMIN, emit, once, startServer } from "./helpers";

let app: Awaited<ReturnType<typeof startServer>>;
let admin: string;
before(async () => {
  app = await startServer();
  admin = await app.admin();
});
after(() => app.stop());

const ROUTES: [string, string][] = [
  ["get", "/admin/overview"], ["get", "/admin/users"], ["get", "/admin/rooms"],
  ["get", "/admin/matches"], ["get", "/admin/invites"], ["post", "/admin/invites"],
  ["post", "/admin/invites/x/revoke"], ["post", "/admin/users/x/status"], ["post", "/admin/users/x/role"],
  ["post", "/admin/users/x/reset-link"], ["post", "/admin/users/x/release"], ["post", "/admin/rooms/ABCDEF/close"],
  ["get", "/admin/actions"], ["post", "/admin/invite-only"],
];

test("usuário comum e visitante não acessam nenhuma rota do painel; admin acessa", async () => {
  const { cookie } = await app.account("Téo");
  for (const [method, url] of ROUTES) {
    const as = (who?: string) => (method === "get" ? app.get(url, who) : app.post(url, {}, who));
    assert.equal((await as(cookie)).status, 403, url);
    assert.equal((await as()).status, 401, url);
    assert.ok(![401, 403].includes((await as(admin)).status), url);
  }
});

test("promover dá acesso na hora e rebaixar tira", async () => {
  const { id, cookie } = await app.account("Uli");
  await app.post(`/admin/users/${id}/role`, { role: "ADMIN" }, admin);
  assert.equal((await app.get("/admin/overview", cookie)).status, 200);
  assert.equal((await app.post(`/admin/users/${id}/role`, { role: "PLAYER" }, cookie)).body.error.code, "OWN_ACCOUNT");
  await app.post(`/admin/users/${id}/role`, { role: "PLAYER" }, admin);
  assert.equal((await app.get("/admin/overview", cookie)).status, 403);
});

test("nem outro admin mexe na conta da chave mestra", async () => {
  const { id, cookie } = await app.account("Vera");
  await app.post(`/admin/users/${id}/role`, { role: "ADMIN" }, admin);
  const master = await app.prisma.user.findUniqueOrThrow({ where: { displayName: ADMIN.name } });
  for (const [path, body] of [["status", { isActive: false }], ["role", { role: "PLAYER" }], ["reset-link", {}]] as const) {
    assert.equal((await app.post(`/admin/users/${master.id}/${path}`, body, cookie)).body.error.code, "MASTER_ACCOUNT");
  }
});

test("ADMIN_PIN vale mesmo com outra senha no banco, mas não promove um jogador comum", async () => {
  await app.prisma.user.update({ where: { displayName: ADMIN.name }, data: { pinHash: null, passwordHash: "x" } });
  assert.ok(await app.admin());
  await app.prisma.user.update({ where: { displayName: ADMIN.name }, data: { role: "PLAYER" } });
  assert.equal(await app.admin(), "");
  await app.prisma.user.update({ where: { displayName: ADMIN.name }, data: { role: "ADMIN" } });
});

test("desativar derruba a sessão, tira da sala e impede o login; ativar devolve", async () => {
  const { id, cookie, email, password } = await app.account("Wal");
  const socket = await app.socket(cookie);
  const { code } = (await emit(socket, "room:create", { gameSlug: "stop" })).data.room;
  const dropped = once(socket, "disconnect");
  await app.post(`/admin/users/${id}/status`, { isActive: false }, admin);
  await dropped;
  assert.equal((await app.get("/auth/me", cookie)).status, 401);
  assert.equal((await app.get("/rooms/" + code)).body.data.room.players, 0);
  const login = () => app.post("/auth/login", { identifier: email, password });
  assert.equal((await login()).body.error.code, "ACCOUNT_DISABLED");
  await app.post(`/admin/users/${id}/status`, { isActive: true }, admin);
  assert.equal((await login()).status, 200);
});

test("busca por nome ou e-mail e gera link para nova senha", async () => {
  const { id } = await app.account("Xisto");
  const found = await app.get("/admin/users?q=XISTO%40exam", admin);
  assert.deepEqual(found.body.data.users.map((user: any) => user.id), [id]);
  assert.equal("passwordHash" in found.body.data.users[0], false);
  const { url } = (await app.post(`/admin/users/${id}/reset-link`, {}, admin)).body.data;
  assert.equal((await app.post("/auth/reset", { token: url.split("#")[1], password: "trocada-123" })).status, 200);
  assert.equal((await app.post("/auth/login", { identifier: "Xisto", password: "trocada-123" })).status, 200);
});

test("lista salas ao vivo e encerra uma com partida, que fica no histórico", async () => {
  const host = await app.socket((await app.account("Yara")).cookie);
  const guest = await app.socket((await app.account("Zeca")).cookie);
  const { code } = (await emit(host, "room:create", { gameSlug: "stop" })).data.room;
  await emit(guest, "room:join", { roomCode: code });
  await emit(host, "lobby:ready", { ready: true });
  await emit(guest, "lobby:ready", { ready: true });
  assert.equal((await emit(host, "game:start")).ok, true);

  const live = (await app.get("/admin/rooms", admin)).body.data.rooms.find((room: any) => room.code === code);
  assert.equal(live.phase, "PLAYING");
  assert.deepEqual(live.players.map((player: any) => player.displayName), ["Yara", "Zeca"]);

  const closed = once(guest, "room:closed");
  assert.equal((await app.post(`/admin/rooms/${code}/close`, {}, admin)).status, 200);
  assert.equal((await closed).reason, "ADMIN_CLOSED");
  assert.equal((await app.get("/rooms/" + code)).status, 404);
  assert.equal((await emit(host, "room:create", { gameSlug: "stop" })).ok, true, "o anfitrião fica livre");

  const { matches } = (await app.get("/admin/matches", admin)).body.data;
  assert.equal(matches[0].status, "ABORTED");
  assert.deepEqual(matches[0].players.map((row: any) => row.user.displayName).sort(), ["Yara", "Zeca"]);
  const overview = (await app.get("/admin/overview", admin)).body.data;
  assert.equal(overview.matchesToday, 1);
  assert.equal(overview.users, await app.prisma.user.count());
});
