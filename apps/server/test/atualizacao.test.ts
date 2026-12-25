import { test } from "node:test";
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { cpSync, mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { PrismaClient } from "@prisma/client";
import { startServer } from "./helpers";

// As migrações da versão sem confirmação de e-mail.
const OLD = ["0_init", "20261224120000_contas_e_recuperacao"];

test("contas de antes continuam entrando depois de atualizar o banco", async () => {
  const dir = mkdtempSync(path.join(tmpdir(), "jogos-upgrade-"));
  const prismaDir = path.resolve(__dirname, "..", "prisma");
  cpSync(path.join(prismaDir, "schema.prisma"), path.join(dir, "schema.prisma"));
  for (const name of [...OLD, "migration_lock.toml"]) {
    cpSync(path.join(prismaDir, "migrations", name), path.join(dir, "migrations", name), { recursive: true });
  }
  const url = "file:" + path.join(dir, "antigo.db").replace(/\\/g, "/");
  execFileSync(
    process.execPath,
    [require.resolve("prisma/build/index.js"), "migrate", "deploy", "--schema", path.join(dir, "schema.prisma")],
    { env: { ...process.env, DATABASE_URL: url }, stdio: "pipe" }
  );

  const old = new PrismaClient({ datasources: { db: { url } } });
  await old.$executeRawUnsafe(`INSERT INTO "User" ("id","displayName") VALUES ('u1','Vovó')`);
  await old.$executeRawUnsafe(`INSERT INTO "User" ("id","displayName","email") VALUES ('u2','Tio','tio@example.com')`);
  await old.$disconnect();

  const app = await startServer({ DATABASE_URL: url }); // aplica as migrações que faltam
  try {
    // Só importa depois do servidor: a configuração é lida na carga dos módulos.
    const { hashPin } = await import("../src/services/auth.service");
    await app.prisma.user.update({ where: { id: "u1" }, data: { pinHash: hashPin("4321") } });
    await app.prisma.user.update({ where: { id: "u2" }, data: { passwordHash: hashPin("girassol-9") } });
    const pin = await app.post("/auth/login", { displayName: "Vovó", pin: "4321" });
    const mail = await app.post("/auth/login", { identifier: "tio@example.com", password: "girassol-9" });
    assert.deepEqual([pin.status, mail.status], [200, 200]);
    assert.equal(await app.prisma.user.count({ where: { id: { in: ["u1", "u2"] }, mustVerifyEmail: false } }), 2);
  } finally {
    await app.stop();
    rmSync(dir, { recursive: true, force: true, maxRetries: 5, retryDelay: 100 });
  }
});
