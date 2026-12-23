// apps/server/prisma/seed.ts
import { initDb, disconnectDb } from "../src/db/client";
import { ensureSeed } from "../src/services/seed.service";

async function run(): Promise<void> {
  try {
    await initDb();
    const result = await ensureSeed();
    console.log(
      "[jogos] seed concluído: " +
        String(result.achievements) +
        " conquistas, admin criado = " +
        String(result.adminCreated)
    );
  } catch (error) {
    console.error("[jogos] seed falhou:", error);
    process.exitCode = 1;
  } finally {
    await disconnectDb();
  }
}

void run().then(() => {
  process.exit(process.exitCode ?? 0);
});