import { after, before, test } from "node:test";
import assert from "node:assert/strict";
import { ADMIN, emit, startServer } from "./helpers";

let app: Awaited<ReturnType<typeof startServer>>;
let admin: string;
before(async () => {
  app = await startServer();
  admin = await app.admin();
});
after(() => app.stop());

const actions = async (page: number | string = 1) => (await app.get("/admin/actions?page=" + page, admin)).body.data;
const newest = async () => {
  const { actorName, action, targetName, detail } = (await actions()).actions[0];
  return [actorName, action, targetName, detail];
};

test("toda ação do painel fica registrada, sem token, link nem e-mail", async () => {
  const { id, email, cookie } = await app.account("Ana");
  const act = (path: string, body: object = {}) => app.post(`/admin/users/${id}/${path}`, body, admin);

  const label = "Tio a@b.co http://x.co/y /convite/z";
  const created = (await app.post("/admin/invites", { label, maxUses: 3, hours: 72 }, admin)).body.data;
  assert.deepEqual(await newest(), [
    ADMIN.name, "INVITE_CREATED", "Tio [oculto] [oculto] [oculto]", "usos: 3, validade: 72 h",
  ]);
  await app.post(`/admin/invites/${created.invite.id}/revoke`, {}, admin);
  assert.equal((await newest())[1], "INVITE_REVOKED");

  await app.post("/admin/invites", { label: "Oi redefinir-senha#abc confirmar-email#d" }, admin);
  assert.equal((await newest())[2], "Oi [oculto] [oculto]");

  const reset = (await act("reset-link")).body.data;
  assert.deepEqual(await newest(), [ADMIN.name, "RESET_LINK_CREATED", "Ana", null]);
  await act("role", { role: "ADMIN" });
  assert.deepEqual(await newest(), [ADMIN.name, "USER_PROMOTED", "Ana", null]);
  await act("role", { role: "PLAYER" });
  assert.equal((await newest())[1], "USER_DEMOTED");
  await act("release");
  assert.equal((await newest())[1], "USER_RELEASED");

  const { code } = (await emit(await app.socket(cookie), "room:create", { gameSlug: "stop" })).data.room;
  await app.post(`/admin/rooms/${code}/close`, {}, admin);
  assert.deepEqual(await newest(), [ADMIN.name, "ROOM_CLOSED", code, null]);

  await act("status", { isActive: false, reason: `Pediu por ${email}` });
  assert.deepEqual(await newest(), [ADMIN.name, "USER_DEACTIVATED", "Ana", "Pediu por [oculto]"]);
  await act("status", { isActive: true });
  assert.deepEqual(await newest(), [ADMIN.name, "USER_ACTIVATED", "Ana", null]);
  await app.post("/admin/invite-only", { enabled: true }, admin);
  assert.deepEqual(await newest(), [ADMIN.name, "SIGNUP_CLOSED", null, null]);
  await app.post("/admin/invite-only", { enabled: false }, admin);
  assert.equal((await newest())[1], "SIGNUP_OPENED");

  const saved = JSON.stringify(await app.prisma.adminAction.findMany());
  for (const secret of [created.invite.token, reset.url.split("#")[1], email, "@", "://"]) {
    assert.equal(saved.includes(secret), false, secret);
  }
});

test("o que é recusado não entra no registro", async () => {
  const { id } = await app.account("Beto");
  const master = await app.prisma.user.findUniqueOrThrow({ where: { displayName: ADMIN.name } });
  const total = await app.prisma.adminAction.count();
  const refused: [string, unknown, number][] = [
    [`/admin/users/${master.id}/status`, { isActive: false }, 409],
    ["/admin/users/nada/status", { isActive: false }, 404],
    [`/admin/users/${id}/status`, { isActive: "não" }, 400],
    [`/admin/users/${id}/status`, { isActive: false, reason: "x".repeat(201) }, 400],
    [`/admin/users/${id}/status`, { isActive: false, reason: 7 }, 400],
    [`/admin/users/${id}/role`, { role: "DONO" }, 400],
    ["/admin/invites", { maxUses: 0 }, 400],
    ["/admin/invites/nada/revoke", {}, 404],
    ["/admin/rooms/ABCDEF/close", {}, 404],
    ["/admin/invite-only", { enabled: "sim" }, 400],
    ["/admin/invite-only", {}, 400],
  ];
  for (const [url, body, status] of refused) assert.equal((await app.post(url, body, admin)).status, status, url);
  assert.equal(await app.prisma.adminAction.count(), total);
  assert.equal((await app.prisma.user.findUniqueOrThrow({ where: { id } })).isActive, true);
});

test("nome de conta com ponto e barra continua legível no registro", async () => {
  const { id } = await app.account("Dr.Ana/Bia");
  await app.post(`/admin/users/${id}/release`, {}, admin);
  assert.equal((await newest())[2], "Dr.Ana/Bia");
});

test("repetir o estado atual não muda o motivo nem grava de novo", async () => {
  const { id } = await app.account("Repetida");
  const status = async (body: object) => (await app.post(`/admin/users/${id}/status`, body, admin)).body.data;
  const before = await app.prisma.adminAction.count();
  await status({ isActive: true });
  assert.equal(await app.prisma.adminAction.count(), before);
  await status({ isActive: false, reason: "Pausa" });
  assert.deepEqual(await status({ isActive: false }), { isActive: false });
  await Promise.all([status({ isActive: false, reason: "Outro" }), status({ isActive: false })]);
  assert.equal((await app.prisma.user.findUniqueOrThrow({ where: { id } })).deactivationReason, "Pausa");
  assert.equal(await app.prisma.adminAction.count(), before + 1);
});

test("sem registro, a ação também não acontece", async () => {
  const { id, cookie } = await app.account("Caio");
  const { code } = (await emit(await app.socket(cookie), "room:create", { gameSlug: "stop" })).data.room;
  await app.prisma.$executeRawUnsafe(
    `CREATE TRIGGER trava BEFORE INSERT ON "AdminAction" BEGIN SELECT RAISE(ABORT, 'sem registro'); END`
  );
  try {
    const invites = await app.prisma.invite.count();
    const status = async (url: string, body: object) => (await app.post(url, body, admin)).status;
    assert.equal(await status(`/admin/users/${id}/status`, { isActive: false }), 500);
    assert.equal(await status(`/admin/users/${id}/role`, { role: "ADMIN" }), 500);
    assert.equal(await status(`/admin/users/${id}/reset-link`, {}), 500);
    assert.equal(await status("/admin/invites", {}), 500);
    assert.equal(await status(`/admin/rooms/${code}/close`, {}), 500);
    assert.equal((await app.get("/rooms/" + code)).status, 200, "a sala continua aberta");
    assert.equal(await status("/admin/invite-only", { enabled: true }), 500);
    const row = await app.prisma.user.findUniqueOrThrow({ where: { id } });
    assert.deepEqual([row.isActive, row.role], [true, "PLAYER"]);
    assert.equal(await app.prisma.passwordReset.count({ where: { userId: id } }), 0);
    assert.equal(await app.prisma.invite.count(), invites);
    assert.equal((await app.get("/auth/signup")).body.data.open, true);
  } finally {
    await app.prisma.$executeRawUnsafe("DROP TRIGGER trava");
  }
});

test("registro vem do mais novo ao mais antigo, em páginas, e continua legível sem a conta", async () => {
  const { id } = await app.account("Sai do site");
  await app.post(`/admin/users/${id}/release`, {}, admin);
  await app.prisma.user.delete({ where: { id } });
  assert.equal((await newest())[2], "Sai do site");

  await app.prisma.adminAction.deleteMany();
  await app.prisma.adminAction.createMany({
    data: Array.from({ length: 51 }, (_, i) => ({
      actorId: "x", actorName: "Chefe", action: "ROOM_CLOSED", targetName: "S" + i, createdAt: new Date(i * 1000),
    })),
  });
  const first = await actions();
  assert.deepEqual([first.pages, first.actions.length, first.actions[0].targetName], [2, 50, "S50"]);
  assert.deepEqual((await actions(2)).actions.map((row: any) => row.targetName), ["S0"]);
  assert.equal((await actions(3)).actions.length, 0);
  for (const bad of ["0", "-1", "1.5", "x", "1e99", ""]) {
    assert.equal((await actions(bad)).actions[0].targetName, "S50", bad);
  }
});

test("cadastro só com convite: barra o cadastro avulso, aceita convite e link de sala aberta", async (t) => {
  t.mock.method(console, "log", () => undefined);
  const host = await app.account("Dora");
  const { code } = (await emit(await app.socket(host.cookie), "room:create", { gameSlug: "stop" })).data.room;
  let n = 0;
  const signUp = (extra: object = {}) => {
    n += 1;
    const account = { displayName: "Pessoa " + n, email: `pessoa${n}@example.com`, password: "girassol-9" };
    return app.post("/auth/register", { ...account, ...extra });
  };
  const open = async (next = "") => (await app.get("/auth/signup?next=" + encodeURIComponent(next))).body.data.open;

  assert.equal(await open(), true, "desligada por padrão");
  assert.equal((await signUp()).status, 200);

  await app.post("/admin/invite-only", { enabled: true }, admin);
  const users = await app.prisma.user.count();
  const alone = await signUp();
  assert.deepEqual([alone.status, alone.body.error.code, alone.cookie], [403, "SIGNUP_CLOSED", ""]);
  // Fechado, a resposta é a mesma para nome ou e-mail livre e já usado.
  assert.deepEqual((await signUp({ email: host.email })).body, alone.body);
  assert.deepEqual((await signUp({ displayName: "Dora" })).body, alone.body);
  assert.deepEqual((await signUp({ displayName: ADMIN.name })).body, alone.body);
  const bad = [
    "/entrar/ZZZZZZ", "/sala/ZZZZZZ", "/salao", "/entrar/", "/entrar?codigo=" + code,
    "/perfil/entrar/" + code, "https://exemplo.com/entrar/" + code, code, [`/entrar/${code}`], { code },
  ];
  for (const next of bad) assert.equal((await signUp({ next })).body.error.code, "SIGNUP_CLOSED", String(next));
  const forged = { room: code, inviteOnly: false, hasRoomLink: true, invitedById: host.id, token: "x".repeat(32) };
  assert.equal((await signUp(forged)).body.error.code, "SIGNUP_CLOSED");
  const fake = { displayName: "Falso", email: "falso@example.com", password: "girassol-9", token: "x".repeat(32) };
  assert.equal((await app.post("/auth/redeem", fake)).body.error.code, "INVITE_INVALID");
  assert.equal(await app.prisma.user.count(), users, "nada foi criado");

  const link = `/entrar/${code}?assistir=1`;
  assert.deepEqual([await open(), await open("/entrar/ZZZZZZ"), await open(link)], [false, false, true]);
  assert.equal((await signUp({ next: link })).status, 200);
  assert.equal((await signUp({ next: "/entrar/" + code.toLowerCase() })).status, 200);

  const { token } = (await app.post("/admin/invites", {}, admin)).body.data.invite;
  assert.equal((await app.post("/auth/redeem", { ...fake, token })).status, 200);

  await app.post(`/admin/rooms/${code}/close`, {}, admin);
  assert.equal((await signUp({ next: link })).body.error.code, "SIGNUP_CLOSED", "sala encerrada não serve");
  await app.post("/admin/invite-only", { enabled: false }, admin);
  assert.equal((await signUp()).status, 200);
});

test("o motivo só aparece para quem acerta a senha; reativar limpa", async () => {
  const { id, email, password } = await app.account("Elis");
  const login = (identifier: string, secret: string) => app.post("/auth/login", { identifier, password: secret });
  const active = await login(email, "chute-errado");
  const status = (body: object) => app.post(`/admin/users/${id}/status`, body, admin);

  await status({ isActive: false, reason: "  Pediu <b>pausa</b>  " });
  const wrong = await login(email, "chute-errado");
  assert.deepEqual([wrong.status, wrong.body], [active.status, active.body]);
  assert.deepEqual((await login("Elis", "chute-errado")).body, active.body);
  assert.deepEqual((await login("ninguem@example.com", "chute-errado")).body, active.body);
  for (const identifier of [email, "Elis"]) {
    const right = await login(identifier, password);
    assert.deepEqual([right.status, right.cookie, right.body.error.code], [403, "", "ACCOUNT_DISABLED"]);
    assert.match(right.body.error.message, /Motivo: Pediu <b>pausa<\/b>$/);
  }
  const row = async () => (await app.get("/admin/users?q=Elis", admin)).body.data.users[0];
  assert.equal((await row()).deactivationReason, "Pediu <b>pausa</b>");

  await status({ isActive: true, reason: "ignorado" });
  assert.equal((await row()).deactivationReason, null);
  assert.equal((await login(email, password)).status, 200);
  await status({ isActive: false, reason: "   " });
  const plain = await login(email, password);
  assert.equal(plain.body.error.message, "Sua conta foi desativada pelo administrador.");
});

test("motivo também vale para PIN e para conta ainda não confirmada, sem revelar o e-mail", async (t) => {
  t.mock.method(console, "log", () => undefined);
  const { hashPin } = await import("../src/services/auth.service");
  const off = { isActive: false, deactivationReason: "Pausa" };
  await app.prisma.user.create({ data: { displayName: "Vovó", pinHash: hashPin("4321"), ...off } });
  const pin = (value: string) => app.post("/auth/login", { displayName: "Vovó", pin: value });
  assert.match((await pin("4321")).body.error.message, /Motivo: Pausa/);
  assert.equal((await pin("0000")).body.error.code, "BAD_CREDENTIALS");

  // Endereço livre e endereço de outra conta precisam responder igual, antes e depois de desativar.
  const owner = await app.account("Fabi");
  const login = async (email: string, password: string) =>
    (await app.post("/auth/login", { identifier: email, password })).body.error?.code;
  for (const [displayName, email] of [["Sonda 1", "livre@example.com"], ["Sonda 2", owner.email]]) {
    const signUp = (name: string, password: string) =>
      app.post("/auth/register", { displayName: name, email, password });
    await signUp(displayName, "senha-da-sonda");
    const { id } = await app.prisma.user.findUniqueOrThrow({ where: { displayName } });
    await app.post(`/admin/users/${id}/status`, { isActive: false }, admin);
    assert.equal(await login(email, "senha-da-sonda"), "ACCOUNT_DISABLED", email);
    assert.equal(await login(email, "chute-errado"), "BAD_CREDENTIALS", email);
    await signUp(displayName + "b", "outra-senha-9");
    assert.equal(await login(email, "outra-senha-9"), "EMAIL_UNVERIFIED", "a conta ativa vem antes");
  }
  assert.equal(await login(owner.email, owner.password), undefined);
});

test("limpeza apaga só conta nunca confirmada, com mais de 7 dias e sem nenhum sinal de uso", async () => {
  const { pruneUnconfirmed } = await import("../src/services/account.service");
  const { prisma } = app;
  await pruneUnconfirmed();
  const day = 86_400_000;
  const old = () => new Date(Date.now() - 7 * day - 60_000);
  const soon = new Date(Date.now() + day);
  const create = async (displayName: string, data: object = {}) =>
    (await prisma.user.create({ data: { displayName, mustVerifyEmail: true, createdAt: old(), ...data } })).id;

  const kept: Record<string, string> = {
    "já liberada ou confirmada": await create("k1", { mustVerifyEmail: false }),
    "com quase 7 dias": await create("k2", { createdAt: new Date(Date.now() - 7 * day + 60_000) }),
    "já entrou": await create("k3", { lastSeenAt: old() }),
    "administrador": await create("k4", { role: "ADMIN" }),
    "desativada pelo administrador": await create("k5", { isActive: false }),
    "sessão, mesmo encerrada": await create("k6", {
      sessions: { create: { tokenHash: "t6", expiresAt: old(), revokedAt: old() } },
    }),
    "convite criado": await create("k7", { invitesCreated: { create: { token: "convite-k7" } } }),
    "link de confirmação ainda válido": await create("k8", {
      emailVerifications: { create: { email: "k8@example.com", tokenHash: "t8", expiresAt: soon } },
    }),
    "link de senha do administrador ainda válido": await create("k9", {
      passwordResets: { create: { tokenHash: "t9", expiresAt: soon } },
    }),
    "anfitriã de partida": await create("k10", { hostedMatches: { create: { roomCode: "A", gameSlug: "stop" } } }),
  };
  const match = await prisma.match.findFirstOrThrow({ where: { hostId: kept["anfitriã de partida"] } });
  const reactivated = await create("k13", { isActive: false });
  await app.post(`/admin/users/${reactivated}/status`, { isActive: true }, admin);
  kept["reativada há pouco"] = reactivated;
  kept["jogou uma partida"] = await create("k11", { matches: { create: { matchId: match.id } } });
  const round = await prisma.round.create({ data: { matchId: match.id, index: 0 } });
  kept["pontuou numa rodada"] = await create("k12", { roundScores: { create: { roundId: round.id } } });
  // O nome da chave mestra, mesmo que a conta não seja de administrador.
  const master = await prisma.user.findUniqueOrThrow({ where: { displayName: ADMIN.name } });
  await prisma.user.update({ where: { id: master.id }, data: { displayName: "Chefe antigo" } });
  kept["conta mestra"] = await create(ADMIN.name);

  const { invite } = (await app.post("/admin/invites", {}, admin)).body.data;
  await prisma.invite.update({ where: { id: invite.id }, data: { usesCount: 1 } });
  const gone = await create("some", {
    email: "some@example.com",
    invitedById: master.id,
    redemptions: { create: { inviteId: invite.id } },
    emailVerifications: { create: { email: "some@example.com", tokenHash: "velho", expiresAt: old() } },
    passwordResets: { create: { tokenHash: "usado", expiresAt: soon, usedAt: old() } },
  });

  assert.equal(await pruneUnconfirmed(), 1);
  assert.equal(await prisma.user.count({ where: { id: gone } }), 0);
  for (const [why, id] of Object.entries(kept)) assert.equal(await prisma.user.count({ where: { id } }), 1, why);
  assert.equal(await pruneUnconfirmed(), 0);
  await prisma.adminAction.updateMany({ where: { targetId: reactivated }, data: { createdAt: old() } });
  assert.equal(await pruneUnconfirmed(), 1, "a proteção de quem foi reativado dura 7 dias");

  // O convite continua gasto: a exclusão não devolve o uso a quem tiver o link antigo.
  const listed = (await app.get("/admin/invites", admin)).body.data.invites.find((row: any) => row.id === invite.id);
  assert.deepEqual([listed.usesCount, listed.redemptions], [1, []]);
  const body = { token: invite.token, displayName: "some", email: "some@example.com", password: "girassol-9" };
  assert.equal((await app.post("/auth/redeem", body)).body.error.code, "INVITE_INVALID");

  await prisma.user.delete({ where: { id: kept["conta mestra"] } });
  await prisma.user.update({ where: { id: master.id }, data: { displayName: ADMIN.name } });
});

test("reenviar e recuperar tratam igual o e-mail livre e o de outra conta, sem entregar link a mais", async (t) => {
  const lines: string[] = [];
  t.mock.method(console, "log", (line: string) => lines.push(line));
  const { pruneUnconfirmed, resendVerification, requestReset } = await import("../src/services/account.service");
  const { prisma } = app;
  await pruneUnconfirmed();
  const confirmed = await app.account("Dona");
  const released = await app.account("Liberada");
  await prisma.user.update({ where: { id: released.id }, data: { emailVerifiedAt: null } });
  const probe = async (displayName: string, email: string) => {
    await app.post("/auth/register", { displayName, email, password: "senha-da-sonda" });
    const { id } = await prisma.user.findUniqueOrThrow({ where: { displayName } });
    await prisma.emailVerification.updateMany({ where: { userId: id }, data: { usedAt: new Date(), createdAt: new Date(0) } });
    await prisma.user.update({ where: { id }, data: { createdAt: new Date(Date.now() - 8 * 86_400_000) } });
    return { id, email };
  };
  const probes = [
    await probe("Alvo livre", "alvo@example.com"),
    await probe("Alvo com dona", confirmed.email),
    await probe("Alvo liberada", released.email),
  ];
  const live = (userId: string) => prisma.emailVerification.count({ where: { userId, usedAt: null } });

  lines.length = 0;
  for (const { id, email } of probes) {
    await resendVerification(email);
    assert.equal(await live(id), 1, email);
  }
  const links = lines.filter((line) => line.includes("/confirmar-email"));
  assert.equal(links.length, 2, "um para o endereço livre e um para a conta liberada");
  assert.equal(lines.filter((line) => line.includes("o dono receberia um aviso")).length, 2);
  assert.equal(await live(released.id), 1);
  assert.equal(await pruneUnconfirmed(), 0);

  // O limite por hora também vale para quem só pediu o endereço.
  for (let i = 0; i < 4; i += 1) await resendVerification(confirmed.email);
  assert.ok((await prisma.emailSend.count({ where: { userId: probes[1].id, kind: "verify" } })) <= 3);

  // Recuperar a senha não pode salvar da limpeza só quem ficou com o endereço.
  const userId = { in: probes.map(({ id }) => id) };
  await prisma.emailVerification.updateMany({ where: { userId }, data: { usedAt: new Date() } });
  for (const { email } of probes) await requestReset(email);
  assert.equal(await pruneUnconfirmed(), 3);
});
