// O que o servidor arruma ao subir: aqui ele roda como processo, com o banco que uma queda deixou.
import { after, before, mock, test } from "node:test";
import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import path from "node:path";
import { startServer } from "./helpers";

let app: Awaited<ReturnType<typeof startServer>>;
before(async () => { app = await startServer(); });
after(() => app.stop());

const DAY_MS = 86_400_000;
const session = (userId: string, tokenHash: string, expiresAt: number, revokedAt?: Date) =>
  app.prisma.session.create({ data: { userId, tokenHash, expiresAt: new Date(expiresAt), revokedAt } });
const tokens = async () => (await app.prisma.session.findMany({ where: { tokenHash: { startsWith: "teste-" } } })).map((row) => row.tokenHash);

test("ao subir, partidas órfãs viram interrompidas e sessões vencidas são apagadas", { timeout: 60_000 }, async () => {
  const { id } = await app.account("Órfã");
  const match = (status: string) =>
    app.prisma.match.create({ data: { roomCode: "ABCDEF", gameSlug: "forca", hostId: id, settingsJson: "{}", status } });
  const orphan = await match("RUNNING");
  const finished = await match("FINISHED");
  await session(id, "teste-vencida", Date.now() - 1000);
  await session(id, "teste-encerrada", Date.now() + DAY_MS, new Date());
  await session(id, "teste-valida", Date.now() + DAY_MS);

  const child = spawn(process.execPath, ["--import", "tsx", "src/index.ts"], {
    cwd: path.resolve(__dirname, ".."),
    env: { ...process.env, PORT: String(20_000 + (process.pid % 12_000)) },
    stdio: ["ignore", "pipe", "inherit"],
  });
  try {
    await new Promise<void>((resolve, reject) => {
      child.stdout.on("data", (chunk) => { if (String(chunk).includes("backend em")) resolve(); });
      child.once("exit", (code) => reject(new Error("o servidor saiu com código " + code)));
    });
    const after = await app.prisma.match.findUniqueOrThrow({ where: { id: orphan.id } });
    assert.equal(after.status, "ABORTED");
    assert.ok(after.endedAt);
    assert.equal((await app.prisma.match.findUniqueOrThrow({ where: { id: finished.id } })).status, "FINISHED");
    assert.deepEqual(await tokens(), ["teste-valida"]);
  } finally {
    child.removeAllListeners("exit");
    const exited = new Promise((resolve) => child.once("exit", resolve));
    child.kill("SIGKILL");
    await exited;
  }
});

test("a limpeza de sessões se repete uma vez por dia", async () => {
  const { keepSessionsPruned } = await import("../src/services/auth.service");
  const { id } = await app.account("Diária");
  mock.timers.enable({ apis: ["setInterval"] });
  try {
    await keepSessionsPruned();
    await session(id, "teste-amanha", Date.now() - 1000);
    mock.timers.tick(DAY_MS - 1);
    await new Promise((resolve) => setTimeout(resolve, 100));
    assert.ok((await tokens()).includes("teste-amanha"));
    mock.timers.tick(1);
    for (let i = 0; i < 50 && (await tokens()).includes("teste-amanha"); i += 1) await new Promise((resolve) => setTimeout(resolve, 20));
    assert.ok(!(await tokens()).includes("teste-amanha"));
  } finally {
    mock.timers.reset();
  }
});
