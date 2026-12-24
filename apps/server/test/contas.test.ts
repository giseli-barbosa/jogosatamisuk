import { after, before, test } from "node:test";
import assert from "node:assert/strict";
import { ADMIN, once, startServer } from "./helpers";

let app: Awaited<ReturnType<typeof startServer>>;
before(async () => { app = await startServer(); });
after(() => app.stop());

const login = (identifier: string, password: string) => app.post("/auth/login", { identifier, password });

async function legacyPlayer(displayName: string, pin: string) {
  const admin = await app.admin();
  const invite = await app.post("/admin/invites", { maxUses: 1 }, admin);
  return app.post("/auth/redeem", { token: invite.body.data.invite.token, displayName, pin });
}

test("cadastro guarda só o hash, abre sessão httpOnly e permite entrar por e-mail ou nome", async () => {
  const ana = await app.post("/auth/register", { displayName: " Ana ", email: "Ana@Example.com", password: "girassol-9" });
  assert.equal(ana.status, 200);
  assert.match(ana.setCookie, /HttpOnly/);
  assert.match(ana.setCookie, /SameSite=Lax/);
  assert.equal((await app.get("/auth/me", ana.cookie)).body.data.user.displayName, "Ana");

  const row = await app.prisma.user.findUniqueOrThrow({ where: { displayName: "Ana" } });
  assert.equal(row.email, "ana@example.com");
  assert.ok(row.passwordHash?.startsWith("scrypt$") && !row.passwordHash.includes("girassol"));
  assert.equal(row.role, "PLAYER");

  assert.equal((await login("ANA@example.com", "girassol-9")).status, 200);
  assert.equal((await login("Ana", "girassol-9")).status, 200);
  assert.equal((await login("Ana", "errada-123")).body.error.code, "BAD_CREDENTIALS");
  assert.equal((await login("ninguem@example.com", "errada-123")).body.error.code, "BAD_CREDENTIALS");
});

test("cadastro recusa dados ruins, repetidos e o nome do administrador", async () => {
  const code = async (body: object) => (await app.post("/auth/register", body)).body.error?.code;
  const ok = { displayName: "Beto", email: "beto@example.com", password: "girassol-9" };
  assert.equal(await code({ ...ok, password: "curta" }), "BAD_PASSWORD");
  assert.equal(await code({ ...ok, email: "sem-arroba" }), "BAD_EMAIL");
  assert.equal(await code({ ...ok, displayName: "a@b" }), "BAD_NAME");
  assert.equal(await code({ ...ok, displayName: ADMIN.name.toUpperCase() }), "NAME_TAKEN");
  assert.equal(await code(ok), undefined);
  assert.equal(await code({ ...ok, email: "outro@example.com" }), "NAME_TAKEN");
  assert.equal(await code({ ...ok, displayName: "Outro", email: "BETO@example.com" }), "EMAIL_TAKEN");
});

test("sair encerra a sessão e derruba o socket aberto", async () => {
  const { cookie } = await app.account("Caio");
  const socket = await app.socket(cookie);
  const closed = once(socket, "disconnect");
  await app.post("/auth/logout", {}, cookie);
  await closed;
  assert.equal((await app.get("/auth/me", cookie)).status, 401);
});

test("quem usa nome e PIN continua entrando e pode completar a conta sem perder o registro", async () => {
  const old = await legacyPlayer("Vovó", "4321");
  assert.equal(old.status, 200);
  const again = await app.post("/auth/login", { displayName: "Vovó", pin: "4321" });
  assert.equal(again.status, 200);

  const body = { email: "vovo@example.com", password: "nova-senha-1" };
  const wrong = await app.post("/me/credentials", { ...body, current: "0000" }, again.cookie);
  assert.equal(wrong.body.error.code, "BAD_CREDENTIALS");
  assert.equal((await app.post("/me/credentials", { ...body, current: "4321" }, again.cookie)).status, 200);

  const upgraded = await login("vovo@example.com", "nova-senha-1");
  assert.equal(upgraded.body.data.user.id, old.body.data.user.id);
  assert.equal((await login("Vovó", "4321")).status, 401, "o PIN deixa de valer");
  assert.equal((await app.get("/auth/me", again.cookie)).status, 200, "a sessão atual continua");
  assert.equal((await app.get("/auth/me", old.cookie)).status, 401, "as outras caem");
});

test("trocar o nome não aceita nome em uso nem o nome reservado", async () => {
  const { cookie } = await app.account("Davi");
  await app.account("Elis");
  const rename = (displayName: string) => app.post("/me/profile", { displayName }, cookie);
  assert.equal((await rename("Elis")).body.error.code, "NAME_TAKEN");
  assert.equal((await rename(ADMIN.name)).body.error.code, "NAME_TAKEN");
  assert.equal((await rename("Davizinho")).body.data.user.displayName, "Davizinho");
});

test("recuperação: link de uso único, sem revelar se o e-mail existe", async (t) => {
  const { email, cookie } = await app.account("Fabi");
  const lines: string[] = [];
  t.mock.method(console, "log", (line: string) => lines.push(line));
  const known = await app.post("/auth/forgot", { email });
  const unknown = await app.post("/auth/forgot", { email: "nada@example.com" });
  assert.deepEqual(known.body, unknown.body);
  assert.equal(known.body.data.emailEnabled, false);

  while (lines.length === 0) await new Promise((resolve) => setTimeout(resolve, 10));
  const token = lines[0].split("#")[1];
  const saved = await app.prisma.passwordReset.findFirstOrThrow();
  assert.notEqual(saved.tokenHash, token);

  assert.equal((await app.post("/auth/reset", { token, password: "outra-senha-1" })).status, 200);
  assert.equal((await app.get("/auth/me", cookie)).status, 401, "sessões antigas caem");
  assert.equal((await login(email, "outra-senha-1")).status, 200);
  assert.equal((await app.post("/auth/reset", { token, password: "outra-senha-2" })).body.error.code, "RESET_INVALID");
});

test("link de recuperação vencido não funciona", async (t) => {
  const { email, id, password } = await app.account("Gael");
  const lines: string[] = [];
  t.mock.method(console, "log", (line: string) => lines.push(line));
  await app.post("/auth/forgot", { email });
  while (lines.length === 0) await new Promise((resolve) => setTimeout(resolve, 10));
  await app.prisma.passwordReset.updateMany({ where: { userId: id }, data: { expiresAt: new Date(0) } });
  const reply = await app.post("/auth/reset", { token: lines[0].split("#")[1], password: "outra-senha-1" });
  assert.equal(reply.body.error.code, "RESET_INVALID");
  assert.equal((await login(email, password)).status, 200);
});

test("muitas senhas erradas bloqueiam a conta por um tempo, mesmo trocando de IP", async () => {
  await app.account("Hugo");
  for (let i = 0; i < 20; i += 1) assert.equal((await login("Hugo", "errada-" + i)).status, 401);
  assert.equal((await login("Hugo", "senha-de-teste")).status, 429);
});

test("sessão perto do fim é renovada junto com o cookie; vencida não entra", async () => {
  const { cookie, id } = await app.account("Iris");
  const soon = new Date(Date.now() + 86_400_000);
  await app.prisma.session.updateMany({ where: { userId: id }, data: { expiresAt: soon } });
  const me = await app.get("/auth/me", cookie);
  const expires = new Date(/Expires=([^;]+)/.exec(me.setCookie)![1]);
  assert.ok(expires.getTime() - soon.getTime() > 20 * 86_400_000);
  await app.prisma.session.updateMany({ where: { userId: id }, data: { expiresAt: new Date(0) } });
  assert.equal((await app.get("/auth/me", cookie)).status, 401);
});
