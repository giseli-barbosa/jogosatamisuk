// Monta a API HTTP sem abrir porta, para o servidor e os testes usarem a mesma aplicação.
import express, { type NextFunction, type Request, type Response } from "express";
import { prisma } from "./db/client";
import { api } from "./http/router";

export function createApp() {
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

  return app;
}
