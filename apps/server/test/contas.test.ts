import { after, before, test, type TestContext } from "node:test";
import assert from "node:assert/strict";
import { ADMIN, once, startServer } from "./helpers";

let app: Awaited<ReturnType<typeof startServer>>;
// O teto diário tem teste próprio (limites.test.ts); aqui ele só atrapalharia a soma dos casos.
before(async () => { app = await startServer({ MAIL_DAILY_LIMIT: "1000" }); });
after(() => app.stop());

const login = (identifier: string, password: string) => app.post("/auth/login", { identifier, password });

/** Conta de antes do cadastro por e-mail: só nome e PIN. */
async function legacyPlayer(displayName: string, pin: string) {
  const { hashPin } = await import("../src/services/auth.service");
  await app.prisma.user.create({ data: { displayName, pinHash: hashPin(pin) } });
  return app.post("/auth/login", { displayName, pin });
}

/** Sem envio configurado, o link sai no console. Devolve uma função que espera o próximo link com o trecho dado. */
function catchLinks(t: TestContext) {
  const lines: string[] = [];
  t.mock.method(console, "log", (line: string) => lines.push(line));
  return async (path: string) => {
    for (let i = 0; i < 300; i += 1) {
      const at = lines.findIndex((line) => line.includes(path));
      if (at >= 0) return new URL(lines.splice(at, 1)[0].split(": ").at(-1)!);
      await new Promise((resolve) => setTimeout(resolve, 10));
    }
    throw new Error("nenhum link com " + path);
  };
}

const tokenOf = (url: URL) => url.hash.slice(1);

test("cadastro só entra depois de confirmar o e-mail; guarda hash e usa cookie httpOnly", async (t) => {
  const link = catchLinks(t);
  const created = await app.post("/auth/register", {
    displayName: " Ana ", email: "Ana@Example.com", password: "girassol-9", next: "/entrar/ABC123?assistir=1",
  });
  assert.equal(created.status, 200);
  assert.equal(created.body.data.confirmEmail, true);
  assert.equal(created.cookie, "", "sem sessão antes de confirmar");
  assert.equal((await login("Ana", "girassol-9")).body.error.code, "EMAIL_UNVERIFIED");
  assert.equal((await login("Ana", "errada-123")).body.error.code, "BAD_CREDENTIALS");

  const url = await link("/confirmar-email");
  assert.equal(url.searchParams.get("next"), "/entrar/ABC123?assistir=1");
  const saved = await app.prisma.emailVerification.findFirstOrThrow({ where: { email: "ana@example.com" } });
  assert.notEqual(saved.tokenHash, tokenOf(url));
  const confirm = (password: string) => app.post("/auth/confirm-email", { token: tokenOf(url), password });
  const info = await app.post("/auth/confirm-email/info", { token: tokenOf(url) });
  assert.deepEqual(info.body.data, { displayName: "Ana" });
  assert.equal((await confirm("errada-123")).body.error.code, "BAD_CREDENTIALS", "o link sozinho não basta");
  const ana = await confirm("girassol-9");
  assert.equal(ana.body.data.signedIn, true);
  assert.equal((await confirm("girassol-9")).body.error.code, "CONFIRM_INVALID");
  assert.match(ana.setCookie, /HttpOnly/);
  assert.match(ana.setCookie, /SameSite=Lax/);
  assert.equal((await app.get("/auth/me", ana.cookie)).body.data.user.displayName, "Ana");

  const row = await app.prisma.user.findUniqueOrThrow({ where: { displayName: "Ana" } });
  assert.equal(row.email, "ana@example.com");
  assert.ok(row.passwordHash?.startsWith("scrypt$") && !row.passwordHash.includes("girassol"));
  assert.equal(row.role, "PLAYER");
  assert.ok(row.emailVerifiedAt);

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
  assert.equal(await code({ ...ok, displayName: "Outro", email: "BETO@example.com" }), undefined, "não revela");
});

test("sair encerra a sessão e derruba o socket aberto", async () => {
  const { cookie } = await app.account("Caio");
  const socket = await app.socket(cookie);
  const closed = once(socket, "disconnect");
  await app.post("/auth/logout", {}, cookie);
  await closed;
  assert.equal((await app.get("/auth/me", cookie)).status, 401);
});

test("quem usa nome e PIN continua entrando e pode completar a conta sem perder o registro", async (t) => {
  const link = catchLinks(t);
  const old = await legacyPlayer("Vovó", "4321");
  assert.equal(old.status, 200);
  const again = await app.post("/auth/login", { displayName: "Vovó", pin: "4321" });
  assert.equal(again.status, 200);

  const body = { email: "vovo@example.com", password: "nova-senha-1" };
  const wrong = await app.post("/me/credentials", { ...body, current: "0000" }, again.cookie);
  assert.equal(wrong.body.error.code, "BAD_CREDENTIALS");
  assert.equal((await app.post("/me/credentials", { ...body, current: "4321" }, again.cookie)).status, 200);

  assert.equal((await login("vovo@example.com", "nova-senha-1")).status, 401, "o e-mail ainda não foi confirmado");
  assert.equal((await login("Vovó", "nova-senha-1")).status, 200, "ninguém fica trancado para fora");
  const confirmed = await app.post("/auth/confirm-email", {
    token: tokenOf(await link("/confirmar-email")),
    password: body.password,
  });
  assert.equal(confirmed.body.data.signedIn, false);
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

test("link de confirmação vencido não vale; reenviar gera outro, com limite e sem revelar contas", async (t) => {
  const link = catchLinks(t);
  const body = { displayName: "Jana", email: "jana@example.com", password: "girassol-9" };
  await app.post("/auth/register", body);
  const old = tokenOf(await link("/confirmar-email"));
  await app.prisma.emailVerification.updateMany({ data: { expiresAt: new Date(0) } });
  const confirm = (token: string) => app.post("/auth/confirm-email", { token, password: body.password });
  assert.equal((await confirm(old)).body.error.code, "CONFIRM_INVALID");

  const known = await app.post("/auth/resend-confirmation", { email: body.email, next: "//site-ruim.com" });
  const unknown = await app.post("/auth/resend-confirmation", { email: "nada@example.com" });
  assert.deepEqual(known.body, unknown.body);
  const url = await link("/confirmar-email");
  assert.equal(url.search, "", "endereço externo é descartado");

  await app.post("/auth/resend-confirmation", { email: body.email });
  const newest = await link("/confirmar-email");
  assert.equal((await confirm(tokenOf(url))).body.error.code, "CONFIRM_INVALID", "reenviar anula o anterior");

  for (let i = 0; i < 3; i += 1) await app.post("/auth/resend-confirmation", { email: body.email });
  await new Promise((resolve) => setTimeout(resolve, 200));
  assert.equal(await app.prisma.emailVerification.count({ where: { email: body.email } }), 3);
  assert.equal((await confirm(tokenOf(newest))).status, 200);
});

test("trocar o e-mail só vale depois de confirmar no endereço novo", async (t) => {
  const link = catchLinks(t);
  const { cookie, id, email, password } = await app.account("Kiko");
  await link("/confirmar-email"); // o do cadastro
  const reply = await app.post("/me/credentials", { current: password, email: "novo@example.com" }, cookie);
  assert.deepEqual([reply.body.data.email, reply.body.data.pendingEmail], [email, "novo@example.com"]);
  const token = tokenOf(await link("/confirmar-email"));
  await app.post("/auth/confirm-email", { token, password });
  assert.equal((await app.prisma.user.findUniqueOrThrow({ where: { id } })).email, "novo@example.com");
});

test("quem recebe o link de senha no e-mail prova que ele é seu; o link do admin não prova", async (t) => {
  const link = catchLinks(t);
  const body = { displayName: "Lia", email: "lia@example.com", password: "senha-de-outro" };
  const id = (await app.post("/auth/register", body)).body.data.user.id;
  const byAdmin = await app.post(`/admin/users/${id}/reset-link`, {}, await app.admin());
  await app.post("/auth/reset", { token: byAdmin.body.data.url.split("#")[1], password: "senha-nova-1" });
  assert.equal((await login("Lia", "senha-nova-1")).body.error.code, "EMAIL_UNVERIFIED");

  await app.post("/auth/forgot", { email: body.email });
  await app.post("/auth/reset", { token: tokenOf(await link("/redefinir-senha")), password: "senha-nova-2" });
  assert.equal((await login("Lia", "senha-nova-2")).status, 200);
});

test("um IP sozinho não dispara e-mails sem parar; pedido recusado não conta", async (t) => {
  t.mock.method(console, "log", () => undefined);
  t.mock.timers.enable({ apis: ["Date"], now: Date.now() });
  const ip = "203.0.113.9";
  let n = 0;
  const signUp = (password = "girassol-9", from = ip) => {
    n += 1;
    return app.post("/auth/register", { displayName: "Fila" + n, email: `fila${n}@example.com`, password }, "", from);
  };
  const nextMinute = () => t.mock.timers.tick(61_000);

  assert.equal((await signUp("curta")).status, 400);
  nextMinute();
  for (let i = 0; i < 10; i += 1) assert.equal((await signUp()).status, 200);
  nextMinute();
  assert.equal((await signUp()).body.error.code, "RATE_LIMITED", "10 por hora");
  assert.equal((await signUp("girassol-9", "203.0.113.10")).status, 200, "outro IP segue normal");

  t.mock.timers.tick(60 * 60_000);
  for (let i = 0; i < 10; i += 1) assert.equal((await signUp()).status, 200);
  t.mock.timers.tick(60 * 60_000);
  assert.equal((await signUp()).body.error.code, "RATE_LIMITED", "20 por dia");
});

test("convite do admin não esbarra no limite por IP nem gasta a cota dele", async (t) => {
  t.mock.method(console, "log", () => undefined);
  t.mock.timers.enable({ apis: ["Date"], now: Date.now() });
  const ip = "203.0.113.20";
  const token = (await app.post("/admin/invites", { maxUses: 21 }, await app.admin())).body.data.invite.token;
  for (let i = 1; i <= 21; i += 1) {
    const body = { token, displayName: "Festa" + i, email: `festa${i}@example.com`, password: "girassol-9" };
    assert.equal((await app.post("/auth/redeem", body, "", ip)).status, 200, `convidado ${i}`);
    if (i % 10 === 0) t.mock.timers.tick(61_000); // o limite de 10 por minuto continua valendo
  }
  const alone = { displayName: "Avulso", email: "avulso@example.com", password: "girassol-9" };
  assert.equal((await app.post("/auth/register", alone, "", ip)).status, 200);
});

test("convite de acesso cria conta com e-mail; o admin pode liberar quem não consegue confirmar", async (t) => {
  const admin = await app.admin();
  const token = (await app.post("/admin/invites", { maxUses: 1 }, admin)).body.data.invite.token;
  const body = { token, displayName: "Mel", email: "mel@example.com", password: "girassol-9" };
  assert.equal((await app.post("/auth/redeem", { token, displayName: "Mel", pin: "1234" })).status, 400);
  const redeemed = await app.post("/auth/redeem", body);
  assert.equal(redeemed.body.data.confirmEmail, true);
  const again = await app.post("/auth/redeem", { ...body, displayName: "Nina", email: "nina@example.com" });
  assert.equal(again.body.error.code, "INVITE_INVALID");

  await app.post(`/admin/users/${redeemed.body.data.user.id}/release`, {}, admin);
  assert.equal((await login("Mel", "girassol-9")).status, 200);
  const row = await app.prisma.user.findUniqueOrThrow({ where: { displayName: "Mel" } });
  assert.equal(row.emailVerifiedAt, null, "liberar não finge que o e-mail foi confirmado");

  const link = catchLinks(t);
  await app.post("/auth/resend-confirmation", { email: "mel@example.com" });
  const confirmed = await app.post("/auth/confirm-email", {
    token: tokenOf(await link("/confirmar-email")),
    password: body.password,
  });
  assert.equal(confirmed.body.data.signedIn, false, "o link não abre sessão em conta já liberada");
});

test("quem só recebeu o e-mail não ativa a conta alheia, e toma o endereço de volta pela senha", async (t) => {
  const link = catchLinks(t);
  const email = "vitima@example.com";
  await app.post("/auth/register", { displayName: "Intruso", email, password: "senha-do-intruso" });
  const token = tokenOf(await link("/confirmar-email"));
  assert.equal((await app.post("/auth/confirm-email", { token, password: "chute-qualquer" })).status, 401);

  await app.post("/auth/forgot", { email });
  await app.post("/auth/reset", { token: tokenOf(await link("/redefinir-senha")), password: "senha-da-dona" });
  assert.equal((await login(email, "senha-da-dona")).status, 200);
  assert.equal((await login(email, "senha-do-intruso")).status, 401);
  const late = await app.post("/auth/confirm-email", { token, password: "senha-da-dona" });
  assert.equal(late.body.error.code, "CONFIRM_INVALID", "o link do intruso morre com a troca de senha");
});

test("o mesmo link de senha usado duas vezes ao mesmo tempo só vale uma", async (t) => {
  const link = catchLinks(t);
  const { email } = await app.account("Nara");
  await app.post("/auth/forgot", { email });
  const token = tokenOf(await link("/redefinir-senha"));
  const replies = await Promise.all(
    ["senha-um-123", "senha-dois-123"].map((password) => app.post("/auth/reset", { token, password }))
  );
  assert.deepEqual(replies.map((reply) => reply.status).sort(), [200, 400]);
});

test("se o endereço novo ganha dono antes da confirmação, nada muda", async (t) => {
  const link = catchLinks(t);
  const { cookie, id, email, password } = await app.account("Otto");
  await app.post("/me/credentials", { current: password, email: "disputado@example.com" }, cookie);
  await link("/confirmar-email"); // o do cadastro
  const token = tokenOf(await link("/confirmar-email"));
  await app.prisma.user.create({ data: { displayName: "Chegou antes", email: "disputado@example.com" } });
  assert.equal((await app.post("/auth/confirm-email", { token, password })).body.error.code, "EMAIL_TAKEN");
  assert.equal((await app.prisma.user.findUniqueOrThrow({ where: { id } })).email, email);
});

test("cadastro, convite e Perfil respondem igual para e-mail livre ou já usado", async (t) => {
  const link = catchLinks(t);
  const owner = await app.account("Quim");
  await link("/confirmar-email"); // o do cadastro de quem é dono do endereço
  const signUp = (displayName: string, email: string) =>
    app.post("/auth/register", { displayName, email, password: "senha-da-sonda" });
  const shape = ({ status, cookie, body }: Awaited<ReturnType<typeof signUp>>) =>
    [status, cookie, body.data.confirmEmail, body.data.emailSent, Object.keys(body.data.user).sort()];

  const free = await signUp("Sonda livre", "livre@example.com");
  const taken = await signUp("Sonda usada", owner.email);
  assert.deepEqual(shape(taken), shape(free));
  assert.equal((await login("livre@example.com", "senha-da-sonda")).body.error.code, "EMAIL_UNVERIFIED");
  assert.equal((await login(owner.email, "senha-da-sonda")).body.error.code, "EMAIL_UNVERIFIED");
  assert.equal((await login(owner.email, "chute-errado")).body.error.code, "BAD_CREDENTIALS");
  assert.equal((await login(owner.email, owner.password)).status, 200, "a conta de quem é dono não muda");
  assert.equal((await signUp("Sonda usada", "terceiro@example.com")).body.error.code, "NAME_TAKEN");
  // Um segundo cadastro com o mesmo endereço muda as respostas do mesmo jeito nos dois casos.
  const second = [["Sonda livre 2", "livre@example.com"], ["Sonda usada 2", owner.email]];
  for (const [displayName, email] of second) {
    await app.post("/auth/register", { displayName, email, password: "outra-senha-9" });
    assert.equal((await login(email, "senha-da-sonda")).body.error.code, "BAD_CREDENTIALS");
    assert.equal((await login(email, "outra-senha-9")).body.error.code, "EMAIL_UNVERIFIED");
  }

  const admin = await app.admin();
  const token = (await app.post("/admin/invites", { maxUses: 1 }, admin)).body.data.invite.token;
  const invited = { token, displayName: "Sonda convite", email: owner.email, password: "senha-da-sonda" };
  assert.equal((await app.post("/auth/redeem", invited)).body.data.confirmEmail, true);

  const rui = await app.account("Rui");
  const change = await app.post("/me/credentials", { current: rui.password, email: owner.email }, rui.cookie);
  const { email, pendingEmail, emailSent } = change.body.data;
  assert.deepEqual([change.status, email, pendingEmail, emailSent], [200, rui.email, owner.email, true]);
  assert.equal((await app.prisma.user.findUniqueOrThrow({ where: { id: rui.id } })).email, rui.email);
});

test("conta nunca confirmada libera o nome quando o link vence; conta que já entrou fica", async (t) => {
  t.mock.method(console, "log", () => undefined);
  const body = { displayName: "Sumida", email: "sumida@example.com", password: "girassol-9" };
  const first = (await app.post("/auth/register", body)).body.data.user.id as string;
  const again = () => app.post("/auth/register", { ...body, email: "sumida2@example.com" });
  const expire = (userId: string) =>
    app.prisma.emailVerification.updateMany({ where: { userId }, data: { expiresAt: new Date(0) } });
  const age = (id: string) =>
    app.prisma.user.update({ where: { id }, data: { createdAt: new Date(Date.now() - 48 * 3_600_000) } });

  assert.equal((await again()).body.error.code, "NAME_TAKEN");
  await age(first);
  assert.equal((await again()).body.error.code, "NAME_TAKEN", "o link ainda vale");
  await expire(first);
  assert.equal((await again()).status, 200);
  assert.equal(await app.prisma.user.count({ where: { id: first } }), 0);

  const admin = await app.admin();
  const token = (await app.post("/admin/invites", { maxUses: 1 }, admin)).body.data.invite.token;
  const invited = { ...body, token, displayName: "Convidada", email: "convidada@example.com" };
  const guest = (await app.post("/auth/redeem", invited)).body.data.user.id as string;
  await age(guest);
  await expire(guest);
  const retry = await app.post("/auth/register", { ...body, displayName: "Convidada", email: "c2@example.com" });
  assert.equal(retry.status, 200, "o convite usado não trava a liberação");

  const used = await app.account("Antiga");
  await age(used.id);
  await expire(used.id);
  const reply = await app.post("/auth/register", { ...body, displayName: "Antiga", email: "nova@example.com" });
  assert.equal(reply.body.error.code, "NAME_TAKEN");
});

test("o link de troca de e-mail vence e só vale uma vez", async (t) => {
  const link = catchLinks(t);
  const { cookie, id, email, password } = await app.account("Vera");
  await link("/confirmar-email"); // o do cadastro
  const change = async (to: string) => {
    await app.post("/me/credentials", { current: password, email: to }, cookie);
    return tokenOf(await link("/confirmar-email"));
  };
  const confirm = (token: string) => app.post("/auth/confirm-email", { token, password });
  const emailNow = async () => (await app.prisma.user.findUniqueOrThrow({ where: { id } })).email;

  const expired = await change("vera2@example.com");
  await app.prisma.emailVerification.updateMany({ where: { userId: id }, data: { expiresAt: new Date(0) } });
  assert.equal((await confirm(expired)).body.error.code, "CONFIRM_INVALID");
  assert.equal(await emailNow(), email);

  const good = await change("vera3@example.com");
  assert.equal((await confirm(good)).status, 200);
  assert.equal((await confirm(good)).body.error.code, "CONFIRM_INVALID");
  assert.equal(await emailNow(), "vera3@example.com");
});
