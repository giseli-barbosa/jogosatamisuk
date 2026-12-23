// apps/server/src/index.ts
import http from "node:http";
import express, { type Request, type Response, type NextFunction } from "express";
import { config } from "./config";
import { initDb, prisma, disconnectDb } from "./db/client";
import { api } from "./http/router";
import { attachRealtime } from "./realtime/io";
import { ensureSeed } from "./services/seed.service";
import { registerPlugins } from "./plugins";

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
  registerPlugins();

  const app = express();
  app.disable("x-powered-by");
  app.set("trust proxy", 1);

  app.get("/healthz", async (_req: Request, res: Response) => {
    try {
      await prisma.$queryRaw`SELECT 1`;
      res.json({ ok: true, uptime: process.uptime() });
    } catch {
      res.status(500).json({ ok: false, error: { code: "DB_UNAVAILABLE" } });
    }
  });

  app.use("/api", api);

  app.use("/api", (_req: Request, res: Response) => {
    res.status(404).json({ ok: false, error: { code: "NOT_FOUND" } });
  });

  app.use((err: unknown, _req: Request, res: Response, _next: NextFunction) => {
    console.error("[jogos] erro não tratado na API:", err);
    if (res.headersSent) return;
    res.status(500).json({ ok: false, error: { code: "INTERNAL" } });
  });

  const server = http.createServer(app);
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