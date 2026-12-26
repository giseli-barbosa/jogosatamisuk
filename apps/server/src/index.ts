// apps/server/src/index.ts
import http from "node:http";
import { config } from "./config";
import { initDb, prisma, disconnectDb } from "./db/client";
import { createApp } from "./app";
import { attachRealtime } from "./realtime/io";
import { ensureSeed } from "./services/seed.service";
import { pruneUnconfirmed } from "./services/account.service";
import { registerPlugins } from "./plugins";

const DAY_MS = 86_400_000;

async function cleanUnconfirmed(): Promise<void> {
  try {
    const removed = await pruneUnconfirmed();
    if (removed > 0) console.log(`[jogos] contas não confirmadas apagadas: ${removed}`);
  } catch (err) {
    console.error("[jogos] falha ao limpar contas não confirmadas:", err);
  }
}

async function abortRunningMatches(): Promise<void> {
  try {
    await prisma.match.updateMany({
      where: { status: "RUNNING" },
      data: { status: "ABORTED", endedAt: new Date() },
    });
  } catch (err) {
    console.error("[jogos] falha ao abortar partidas em andamento:", err);
  }
}

async function main(): Promise<void> {
  await initDb();
  await ensureSeed();
  await cleanUnconfirmed();
  setInterval(() => void cleanUnconfirmed(), DAY_MS).unref();
  registerPlugins();

  const server = http.createServer(createApp());
  const io = attachRealtime(server);

  let shuttingDown = false;
  const shutdown = async (signal: string): Promise<void> => {
    if (shuttingDown) return;
    shuttingDown = true;
    console.log(`[jogos] ${signal} recebido, encerrando com graça`);

    const force = setTimeout(() => {
      console.error("[jogos] encerramento forçado após timeout");
      process.exit(1);
    }, 8000);

    try {
      io.close();
      await new Promise<void>((resolve) => server.close(() => resolve()));
      await abortRunningMatches();
      await disconnectDb();
      clearTimeout(force);
      console.log("[jogos] encerrado");
      process.exit(0);
    } catch (err) {
      console.error("[jogos] erro no encerramento:", err);
      clearTimeout(force);
      process.exit(1);
    }
  };

  process.on("SIGTERM", () => { void shutdown("SIGTERM"); });
  process.on("SIGINT", () => { void shutdown("SIGINT"); });
  process.on("unhandledRejection", (reason) => {
    console.error("[jogos] unhandledRejection:", reason);
  });
  process.on("uncaughtException", (err) => {
    console.error("[jogos] uncaughtException:", err);
    void shutdown("uncaughtException");
  });

  server.listen(config.PORT, "0.0.0.0", () => {
    console.log(`[jogos] backend em :${config.PORT} (${config.isProd ? "produção" : "dev"})`);
    console.log(`[jogos] origem pública: ${config.PUBLIC_ORIGIN}`);
  });
}

main().catch((err) => {
  console.error("[jogos] falha fatal no bootstrap:", err);
  process.exit(1);
});