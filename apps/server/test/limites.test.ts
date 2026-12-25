import { after, before, test } from "node:test";
import assert from "node:assert/strict";
import { startServer } from "./helpers";

const realFetch = globalThis.fetch;
const subjects: string[] = [];
globalThis.fetch = async (input, init) => {
  if (!String(input).startsWith("https://api.resend.com/")) return realFetch(input, init);
  subjects.push(JSON.parse(String(init?.body)).subject);
  return Response.json({ id: "teste" });
};

let app: Awaited<ReturnType<typeof startServer>>;
// Teto de 6 por dia: cadastro e confirmação usam no máximo 4.
before(async () => { app = await startServer({ RESEND_API_KEY: "re_teste", MAIL_DAILY_LIMIT: "6" }); });
after(async () => {
  await app.stop();
  globalThis.fetch = realFetch;
});

test("o teto do dia segura os cadastros e reserva o resto para quem já tem conta", async (t) => {
  t.mock.method(console, "warn", () => undefined);
  const rita = await app.account("Rita");
  const emailSent: boolean[] = [];
  for (let i = 0; i < 5; i += 1) {
    const body = { displayName: "Lote" + i, email: `lote${i}@example.com`, password: "girassol-9" };
    emailSent.push((await app.post("/auth/register", body)).body.data.emailSent);
  }
  assert.deepEqual(emailSent, [true, true, true, false, false]);
  // O convite não passa pelo limite por IP, mas respeita o teto do dia.
  const token = (await app.post("/admin/invites", { maxUses: 1 }, await app.admin())).body.data.invite.token;
  const guest = { token, displayName: "Convidada", email: "convidada@example.com", password: "girassol-9" };
  const redeemed = await app.post("/auth/redeem", guest);
  assert.deepEqual([redeemed.status, redeemed.body.data.emailSent], [200, false]);

  for (let i = 0; i < 3; i += 1) {
    await app.post("/auth/forgot", { email: rita.email });
    await new Promise((resolve) => setTimeout(resolve, 200));
  }
  assert.equal(subjects.filter((subject) => /Redefinir/.test(subject)).length, 2);
  assert.equal(subjects.length, 6, "nunca passa do teto");
});
