import { after, before, test } from "node:test";
import assert from "node:assert/strict";
import { startServer } from "./helpers";

let app: Awaited<ReturnType<typeof startServer>>;
before(async () => { app = await startServer({ NODE_ENV: "production", RESEND_API_KEY: "  " }); });
after(() => app.stop());

test("em produção sem RESEND_API_KEY, a conta entra sem confirmar e o painel avisa", async () => {
  const reply = await app.post("/auth/register", { displayName: "Ana", email: "ana@example.com", password: "girassol-9" });
  assert.equal(reply.body.data.confirmEmail, false);
  assert.equal((await app.get("/auth/me", reply.cookie)).body.data.user.displayName, "Ana");
  const row = await app.prisma.user.findUniqueOrThrow({ where: { displayName: "Ana" } });
  assert.equal(row.emailVerifiedAt, null, "entrar sem confirmar não marca o e-mail como confirmado");
  assert.equal((await app.get("/admin/overview", await app.admin())).body.data.emailEnabled, false);
});
