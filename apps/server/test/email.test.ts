import { after, afterEach, before, test } from "node:test";
import assert from "node:assert/strict";
import { startServer } from "./helpers";

interface Sent {
  auth: string | null;
  key: string | null;
  mail: { from: string; to: string[]; subject: string; text: string; html: string };
}

// Resend simulado: nenhuma chamada sai da máquina; o resto do fetch continua de verdade.
const accept = () => Response.json({ id: "teste" });
const realFetch = globalThis.fetch;
let sent: Sent[] = [];
let answer: () => Response | Promise<Response> = accept;
globalThis.fetch = async (input, init) => {
  if (!String(input).startsWith("https://api.resend.com/")) return realFetch(input, init);
  assert.equal(String(input), "https://api.resend.com/emails");
  const headers = new Headers(init?.headers);
  sent.push({ auth: headers.get("authorization"), key: headers.get("idempotency-key"), mail: JSON.parse(String(init?.body)) });
  return answer();
};

let app: Awaited<ReturnType<typeof startServer>>;
before(async () => { app = await startServer({ RESEND_API_KEY: "re_teste", MAIL_DAILY_LIMIT: "1000" }); });
afterEach(() => { sent = []; answer = accept; });
after(async () => {
  await app.stop();
  globalThis.fetch = realFetch;
});

async function received(to: string, subject: RegExp): Promise<Sent> {
  for (let i = 0; i < 300; i += 1) {
    const found = sent.find(({ mail }) => mail.to.includes(to) && subject.test(mail.subject));
    if (found) return found;
    await new Promise((resolve) => setTimeout(resolve, 10));
  }
  throw new Error("nenhum e-mail " + subject + " para " + to);
}

const signUp = (displayName: string, email: string) =>
  app.post("/auth/register", { displayName, email, password: "girassol-9" });

test("com a chave, o cadastro envia a confirmação e, depois de confirmar, as boas-vindas", async () => {
  const email = "joana@example.com";
  const reply = await signUp("Joana <b>", email);
  assert.deepEqual([reply.body.data.confirmEmail, reply.body.data.emailSent], [true, true]);
  const { auth, mail } = await received(email, /Confirme seu e-mail/);
  assert.equal(auth, "Bearer re_teste");
  assert.equal(mail.from, "Jogos entre amigos <noreply@jogos.atamis.uk>", "remetente padrão");
  assert.match(mail.html, /Joana &lt;b&gt;/, "o nome é escapado no HTML");
  assert.match(mail.text, /24 horas/);
  const token = /\/confirmar-email#([\w-]{43})/.exec(mail.text)![1];
  assert.ok(mail.html.includes(token));
  const confirmed = await app.post("/auth/confirm-email", { token, password: "girassol-9" });
  assert.equal(confirmed.body.data.signedIn, true);
  await received(email, /Boas-vindas/);
});

test("com a chave, a recuperação envia o link e a troca de senha é avisada", async () => {
  const { email } = await app.account("Karen");
  assert.equal((await app.post("/auth/forgot", { email })).body.data.emailEnabled, true);
  const { mail } = await received(email, /Redefinir a senha/);
  const token = /\/redefinir-senha#([\w-]{43})/.exec(mail.text)![1];
  assert.equal((await app.post("/auth/reset", { token, password: "outra-senha-1" })).status, 200);
  await received(email, /Sua senha foi alterada/);
});

test("falha passageira é repetida uma vez, com a mesma chave de idempotência", async () => {
  let calls = 0;
  answer = () => {
    calls += 1;
    if (calls === 1) throw new TypeError("fetch failed");
    return accept();
  };
  assert.equal((await signUp("Leo", "leo@example.com")).body.data.emailSent, true);
  assert.equal(sent.length, 2);
  assert.ok(sent[0].key);
  assert.equal(sent[0].key, sent[1].key);
});

test("recusa definitiva não é repetida; a conta fica criada, a resposta avisa e a chave não vai ao log", async (t) => {
  const log = t.mock.method(console, "error", () => undefined);
  answer = () => Response.json({ name: "validation_error", message: "domain is not verified" }, { status: 403 });
  const reply = await signUp("Mia", "mia@example.com");
  assert.deepEqual([reply.status, reply.body.data.confirmEmail, reply.body.data.emailSent], [200, true, false]);
  assert.equal(sent.length, 1);
  const logged = log.mock.calls.flatMap((call) => call.arguments).map(String).join(" ");
  assert.match(logged, /403 validation_error domain is not verified/);
  assert.doesNotMatch(logged, /re_teste/);
});

const pause = () => new Promise((resolve) => setTimeout(resolve, 500));
const count = (to: string, subject: RegExp) =>
  sent.filter(({ mail }) => mail.to.includes(to) && subject.test(mail.subject)).length;

test("pedidos simultâneos não furam o limite de 3 por hora", async () => {
  const email = "alvo@example.com";
  await signUp("Alvo", email);
  const rosa = await app.account("Rosa");
  await Promise.all(Array.from({ length: 8 }, () => app.post("/auth/resend-confirmation", { email })));
  await Promise.all(Array.from({ length: 8 }, () => app.post("/auth/forgot", { email: rosa.email })));
  await pause();
  assert.equal(count(email, /Confirme/), 3, "o do cadastro e mais dois");
  assert.equal(count(rosa.email, /Redefinir/), 3);
});

test("envio recusado pelo Resend não gasta a cota da conta", async (t) => {
  t.mock.method(console, "error", () => undefined);
  answer = () => Response.json({ name: "daily_quota_exceeded" }, { status: 429 });
  const email = "nico@example.com";
  await signUp("Nico", email);
  for (let i = 0; i < 3; i += 1) await app.post("/auth/resend-confirmation", { email });
  await pause();
  sent = [];
  answer = accept;
  await app.post("/auth/resend-confirmation", { email });
  await received(email, /Confirme/);
});

test("reenvio que falha não derruba o link que a pessoa já tem", async (t) => {
  t.mock.method(console, "error", () => undefined);
  const email = "pia@example.com";
  await signUp("Pia", email);
  const { mail } = await received(email, /Confirme/);
  const token = /\/confirmar-email#([\w-]{43})/.exec(mail.text)![1];
  answer = () => Response.json({ name: "validation_error" }, { status: 403 });
  await app.post("/auth/resend-confirmation", { email });
  await pause();
  assert.equal((await app.post("/auth/confirm-email", { token, password: "girassol-9" })).status, 200);
});

test("endereço que já tem conta recebe um aviso, não um link", async () => {
  const owner = await app.account("Sol");
  sent = [];
  assert.equal((await signUp("Curiosa", owner.email)).body.data.emailSent, true);
  const { mail } = await received(owner.email, /já tem uma conta/);
  assert.match(mail.text, /\/esqueci-senha/);
  assert.doesNotMatch(mail.text, /confirmar-email/);
});

test("cadastros repetidos com o endereço de outra pessoa não enchem a caixa dela", async () => {
  const owner = await app.account("Lia"); // o cadastro dela já é a primeira mensagem da hora
  sent = [];
  const replies = await Promise.all([0, 1, 2, 3, 4].map((n) => signUp("Chato" + n, owner.email)));
  assert.deepEqual(replies.map((reply) => reply.body.data.emailSent), [true, true, true, true, true]);
  await pause();
  assert.equal(count(owner.email, /já tem uma conta/), 2);
});

test("o painel sabe que o envio está ligado", async () => {
  assert.equal((await app.get("/admin/overview", await app.admin())).body.data.emailEnabled, true);
});
