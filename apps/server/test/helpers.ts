// Sobe a API e o Socket.IO de verdade sobre um banco temporário, criado pelas migrações.
import { execFileSync } from "node:child_process";
import http from "node:http";
import { mkdtempSync, rmSync } from "node:fs";
import type { AddressInfo } from "node:net";
import { tmpdir } from "node:os";
import path from "node:path";
import { io as connect, type Socket } from "socket.io-client";

export const ADMIN = { name: "Chefe", pin: "98765432" };
const ORIGIN = "http://localhost:3005";

export interface Reply {
  status: number;
  body: any;
  cookie: string;
  setCookie: string;
}

let nextIp = 1;

export async function startServer(env: Record<string, string> = {}) {
  const dir = mkdtempSync(path.join(tmpdir(), "jogos-test-"));
  Object.assign(process.env, {
    NODE_ENV: "test",
    DATABASE_URL: "file:" + path.join(dir, "test.db").replace(/\\/g, "/"),
    PUBLIC_ORIGIN: ORIGIN,
    SESSION_SECRET: "segredo-somente-para-testes",
    ADMIN_NAME: ADMIN.name,
    ADMIN_PIN: ADMIN.pin,
    TOKEN_TTL_DAYS: "30",
    RESEND_API_KEY: "",
    MAIL_FROM: "",
    MAIL_DAILY_LIMIT: "",
    ...env,
  });
  const server = path.resolve(__dirname, "..");
  execFileSync(process.execPath, [require.resolve("prisma/build/index.js"), "migrate", "deploy"], {
    cwd: server,
    env: process.env,
    stdio: "pipe",
  });

  // Importa só agora: a configuração é lida do ambiente na carga dos módulos.
  const { initDb, disconnectDb, prisma } = await import("../src/db/client");
  const { ensureSeed } = await import("../src/services/seed.service");
  const { registerPlugins } = await import("../src/plugins");
  const { createApp } = await import("../src/app");
  const { attachRealtime } = await import("../src/realtime/io");
  const { rooms } = await import("../src/realtime/rooms/RoomManager");
  await initDb();
  await ensureSeed();
  registerPlugins();

  const httpServer = http.createServer(createApp());
  const io = attachRealtime(httpServer);
  await new Promise<void>((resolve) => httpServer.listen(0, "127.0.0.1", resolve));
  const base = "http://127.0.0.1:" + (httpServer.address() as AddressInfo).port;
  const sockets: Socket[] = [];

  /** Cada chamada usa um IP próprio, para o limite por IP não interferir. */
  async function call(method: string, url: string, body?: unknown, cookie = "", ip?: string): Promise<Reply> {
    const res = await fetch(base + "/api" + url, {
      method,
      headers: {
        "content-type": "application/json",
        origin: ORIGIN,
        cookie,
        "x-forwarded-for": ip ?? "10.0." + (nextIp >> 8) + "." + (nextIp++ & 255),
      },
      body: body === undefined ? undefined : JSON.stringify(body),
    });
    const setCookie = res.headers.getSetCookie()[0] ?? "";
    return { status: res.status, body: await res.json(), setCookie, cookie: setCookie.split(";")[0] };
  }

  return {
    prisma,
    get: (url: string, cookie?: string) => call("GET", url, undefined, cookie),
    post: (url: string, body: unknown, cookie?: string, ip?: string) => call("POST", url, body, cookie, ip),
    async account(displayName: string, password = "senha-de-teste") {
      const email = displayName.normalize("NFD").replace(/\W/g, "").toLowerCase() + "@example.com";
      const reply = await call("POST", "/auth/register", { displayName, email, password });
      if (reply.status !== 200) throw new Error("cadastro falhou: " + JSON.stringify(reply.body));
      const id = reply.body.data.user.id as string;
      await prisma.user.update({ where: { id }, data: { mustVerifyEmail: false, emailVerifiedAt: new Date() } });
      const { cookie } = await call("POST", "/auth/login", { identifier: email, password });
      return { cookie, id, email, password };
    },
    async admin() {
      return (await call("POST", "/auth/login", { displayName: ADMIN.name, pin: ADMIN.pin })).cookie;
    },
    async socket(cookie: string) {
      const socket = connect(base, { transports: ["websocket"], extraHeaders: { cookie }, forceNew: true, reconnection: false });
      sockets.push(socket);
      await new Promise<void>((resolve, reject) => {
        socket.once("connect", resolve);
        socket.once("connect_error", reject);
      });
      return socket;
    },
    async stop() {
      for (const socket of sockets) socket.disconnect();
      rooms.stopGc();
      rooms.reset();
      await new Promise<void>((resolve) => void io.close(() => resolve()));
      await disconnectDb();
      rmSync(dir, { recursive: true, force: true, maxRetries: 5, retryDelay: 100 });
    },
  };
}

export const emit = (socket: Socket, event: string, payload: unknown = {}): Promise<any> =>
  socket.timeout(5000).emitWithAck(event, payload);

export const once = (socket: Socket, event: string): Promise<any> =>
  new Promise((resolve) => socket.once(event, resolve));
