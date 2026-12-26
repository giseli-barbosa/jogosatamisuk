// Peças compartilhadas pelas rotas HTTP: resposta, cookie, sessão e limites.
import type { NextFunction, Request, RequestHandler, Response } from "express";
import type { PublicUser } from "@jogos/shared";
import { config } from "../config";
import * as auth from "../services/auth.service";

export type AuthedRequest = Request & { user: PublicUser; sessionId: string; sessionExpiresAt: Date };

type AsyncHandler = (req: Request, res: Response, next: NextFunction) => Promise<unknown>;

export function wrap(handler: AsyncHandler): RequestHandler {
  return (req, res, next) => {
    Promise.resolve(handler(req, res, next)).catch(next);
  };
}

export function fail(res: Response, status: number, code: string, message?: string): void {
  res.status(status).json({ ok: false, error: message ? { code, message } : { code } });
}

const ERROR_STATUS: Record<string, number> = {
  BAD_CREDENTIALS: 401,
  EMAIL_TAKEN: 409,
  NAME_TAKEN: 409,
  MASTER_ACCOUNT: 409,
  RESET_INVALID: 400,
  CONFIRM_INVALID: 400,
  INVITE_INVALID: 400,
  SIGNUP_CLOSED: 403,
  RATE_LIMITED: 429,
};

/** Responde erros conhecidos dos serviços; os demais seguem para o tratamento geral (500). */
export function failKnown(res: Response, error: unknown): void {
  const code = (error as { code?: unknown } | null)?.code;
  const status = typeof code === "string" ? ERROR_STATUS[code] : undefined;
  if (!status) throw error;
  fail(res, status, code as string, (error as Error).message);
}

export function readToken(req: Request): string | undefined {
  const match = (req.headers.cookie ?? "").match(/(?:^|;\s*)jogos_session=([^;]+)/);
  if (!match) return undefined;
  try {
    return decodeURIComponent(match[1]);
  } catch {
    return undefined;
  }
}

function writeCookie(res: Response, value: string, lifetime: string): void {
  const parts = [auth.SESSION_COOKIE_NAME + "=" + value, "Path=/", "HttpOnly", "SameSite=Lax", lifetime];
  if (config.isProd) parts.push("Secure");
  res.setHeader("Set-Cookie", parts.join("; "));
}

export function setSessionCookie(res: Response, token: string, expiresAt: Date): void {
  writeCookie(res, token, "Expires=" + expiresAt.toUTCString());
}

export function clearSessionCookie(res: Response): void {
  writeCookie(res, "", "Max-Age=0");
}

export function publicUser(user: {
  id: string;
  displayName: string;
  avatarId: string;
  role: string;
}): PublicUser {
  return {
    id: user.id,
    displayName: user.displayName,
    avatarId: user.avatarId,
    role: user.role === "ADMIN" ? "ADMIN" : "PLAYER",
  };
}

export const requireSession: RequestHandler = wrap(async (req, res, next) => {
  const session = await auth.sessionByToken(readToken(req));
  if (!session) {
    fail(res, 401, "UNAUTHORIZED");
    return;
  }
  const authed = req as AuthedRequest;
  authed.user = publicUser(session.user);
  authed.sessionId = session.id;
  authed.sessionExpiresAt = session.expiresAt;
  next();
});

/** Usar sempre depois de requireSession. O papel vem do banco a cada requisição. */
export const requireAdmin: RequestHandler = (req, res, next) => {
  if ((req as AuthedRequest).user?.role !== "ADMIN") {
    fail(res, 403, "FORBIDDEN");
    return;
  }
  next();
};

class HitCounter {
  private hits = new Map<string, { count: number; resetAt: number }>();

  constructor(private readonly max: number, private readonly windowMs: number) {
    setInterval(() => {
      const now = Date.now();
      for (const [key, entry] of this.hits) if (entry.resetAt < now) this.hits.delete(key);
    }, 5 * 60_000).unref();
  }

  blocked(key: string): boolean {
    const entry = this.hits.get(key);
    return Boolean(entry && entry.resetAt >= Date.now() && entry.count >= this.max);
  }

  add(key: string): void {
    const now = Date.now();
    const entry = this.hits.get(key);
    if (!entry || entry.resetAt < now) this.hits.set(key, { count: 1, resetAt: now + this.windowMs });
    else entry.count += 1;
  }

  clear(key: string): void {
    this.hits.delete(key);
  }

  undo(key: string): void {
    const entry = this.hits.get(key);
    if (entry && entry.count > 0) entry.count -= 1;
  }
}

export function limitByIp(max: number, windowMs = 60_000): RequestHandler {
  const counter = new HitCounter(max, windowMs);
  return (req, res, next) => {
    const key = req.ip ?? "unknown";
    if (counter.blocked(key)) {
      fail(res, 429, "RATE_LIMITED");
      return;
    }
    counter.add(key);
    next();
  };
}

export const authLimiter = limitByIp(10);

// Pedidos que podem gerar e-mail, por IP: uma pessoa sozinha não gasta a cota do dia.
const mailPerHour = new HitCounter(10, 60 * 60_000);
const mailPerDay = new HitCounter(20, 24 * 60 * 60_000);

export const mailByIp: RequestHandler = (req, res, next) => {
  const key = req.ip ?? "unknown";
  if (mailPerHour.blocked(key) || mailPerDay.blocked(key)) return fail(res, 429, "RATE_LIMITED");
  mailPerHour.add(key);
  mailPerDay.add(key);
  // Pedido recusado não gera e-mail, então não conta.
  res.on("finish", () => {
    if (res.statusCode < 400) return;
    mailPerHour.undo(key);
    mailPerDay.undo(key);
  });
  next();
};

// Erros de senha por conta, para que trocar de IP não ajude a adivinhar um PIN.
export const failedLogins = new HitCounter(20, 15 * 60_000);
