// apps/server/src/http/router.ts
import { Router, json, type Request, type Response, type NextFunction } from "express";
import { z } from "zod";
import { GAME_SLUGS, type GameSlug, type PublicUser } from "@jogos/shared";
import { prisma } from "../db/client";
import { config } from "../config";
import * as auth from "../services/auth.service";
import * as invites from "../services/invite.service";

export const api = Router();
api.use(json({ limit: "16kb" }));

const COOKIE = "jogos_session";
type AuthedRequest = Request & { user: PublicUser };

type AsyncHandler = (req: Request, res: Response, next: NextFunction) => Promise<unknown>;

function wrap(handler: AsyncHandler) {
  return (req: Request, res: Response, next: NextFunction): void => {
    Promise.resolve(handler(req, res, next)).catch(next);
  };
}

export function readToken(req: Request): string | undefined {
  const header = req.headers.cookie ?? "";
  const match = header.match(/(?:^|;\s*)jogos_session=([^;]+)/);
  return match ? decodeURIComponent(match[1]) : undefined;
}

function setSessionCookie(res: Response, token: string, expiresAt: Date): void {
  const parts = [
    COOKIE + "=" + token,
    "Path=/",
    "HttpOnly",
    "SameSite=Lax",
    "Expires=" + expiresAt.toUTCString(),
  ];
  if (config.isProd) parts.push("Secure");
  res.setHeader("Set-Cookie", parts.join("; "));
}

function clearSessionCookie(res: Response): void {
  const parts = [COOKIE + "=", "Path=/", "HttpOnly", "SameSite=Lax", "Max-Age=0"];
  if (config.isProd) parts.push("Secure");
  res.setHeader("Set-Cookie", parts.join("; "));
}

function publicUser(user: {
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

function fail(res: Response, status: number, code: string, message?: string): void {
  res.status(status).json({ ok: false, error: message ? { code, message } : { code } });
}

api.use((req: Request, res: Response, next: NextFunction) => {
  if (req.method === "POST" || req.method === "DELETE" || req.method === "PATCH") {
    const origin = req.headers.origin;
    if (origin && origin !== config.PUBLIC_ORIGIN) {
      fail(res, 403, "BAD_ORIGIN");
      return;
    }
  }
  next();
});

const authHits = new Map<string, { count: number; resetAt: number }>();

function authLimiter(req: Request, res: Response, next: NextFunction): void {
  const ip = req.ip ?? "unknown";
  const now = Date.now();
  const entry = authHits.get(ip);
  if (!entry || entry.resetAt < now) {
    authHits.set(ip, { count: 1, resetAt: now + 60_000 });
    next();
    return;
  }
  entry.count += 1;
  if (entry.count > 10) {
    fail(res, 429, "RATE_LIMITED");
    return;
  }
  next();
}

setInterval(() => {
  const now = Date.now();
  const keys = Array.from(authHits.keys());
  for (let i = 0; i < keys.length; i += 1) {
    const entry = authHits.get(keys[i]);
    if (!entry || entry.resetAt < now) authHits.delete(keys[i]);
  }
}, 5 * 60_000).unref();

async function requireSession(req: Request, res: Response, next: NextFunction): Promise<void> {
  const session = await auth.sessionByToken(readToken(req));
  if (!session) {
    fail(res, 401, "UNAUTHORIZED");
    return;
  }
  (req as AuthedRequest).user = publicUser(session.user);
  next();
}

function requireAdmin(req: Request, res: Response, next: NextFunction): void {
  if ((req as AuthedRequest).user?.role !== "ADMIN") {
    fail(res, 403, "FORBIDDEN");
    return;
  }
  next();
}

api.post(
  "/auth/redeem",
  authLimiter,
  wrap(async (req, res) => {
    const parsed = z
      .object({
        token: z.string().min(10).max(128),
        displayName: z.string().min(2).max(24),
        avatarId: z.string().max(24).optional(),
        pin: z.string().min(4).max(12),
      })
      .safeParse(req.body);
    if (!parsed.success) {
      fail(res, 400, "INVALID_BODY");
      return;
    }
    try {
      const { user, session } = await invites.redeemInvite(parsed.data, req.headers["user-agent"]);
      setSessionCookie(res, session.token, session.expiresAt);
      res.json({ ok: true, data: { user: publicUser(user) } });
    } catch (error) {
      const code =
        typeof error === "object" && error !== null && "code" in error
          ? String((error as { code?: unknown }).code)
          : "ERROR";
      const message = error instanceof Error ? error.message : "Falha ao resgatar convite";
      fail(res, 400, code, message);
    }
  })
);

api.post(
  "/auth/login",
  authLimiter,
  wrap(async (req, res) => {
    const parsed = z
      .object({ displayName: z.string().min(1).max(24), pin: z.string().min(1).max(12) })
      .safeParse(req.body);
    if (!parsed.success) {
      fail(res, 400, "INVALID_BODY");
      return;
    }
    const user = await prisma.user.findUnique({ where: { displayName: parsed.data.displayName } });
    if (!user || !user.pinHash || !user.isActive || !auth.verifyPin(parsed.data.pin, user.pinHash)) {
      fail(res, 401, "BAD_CREDENTIALS");
      return;
    }
    const session = await auth.createSession(user.id, req.headers["user-agent"]);
    await prisma.user.update({ where: { id: user.id }, data: { lastSeenAt: new Date() } });
    setSessionCookie(res, session.token, session.expiresAt);
    res.json({ ok: true, data: { user: publicUser(user) } });
  })
);

api.post(
  "/auth/logout",
  wrap(async (req, res) => {
    await auth.revokeToken(readToken(req));
    clearSessionCookie(res);
    res.json({ ok: true, data: {} });
  })
);

api.get(
  "/auth/me",
  wrap(async (req, res) => {
    await new Promise<void>((resolve) => requireSession(req, res, () => resolve()));
    if (res.headersSent) return;
    res.json({ ok: true, data: { user: (req as AuthedRequest).user } });
  })
);

api.get(
  "/admin/invites",
  wrap(async (req, res) => {
    await new Promise<void>((resolve) => requireSession(req, res, () => resolve()));
    if (res.headersSent) return;
    requireAdmin(req, res, () => undefined);
    if (res.headersSent) return;
    const list = await invites.listInvites();
    res.json({ ok: true, data: { invites: list } });
  })
);

api.post(
  "/admin/invites",
  wrap(async (req, res) => {
    await new Promise<void>((resolve) => requireSession(req, res, () => resolve()));
    if (res.headersSent) return;
    requireAdmin(req, res, () => undefined);
    if (res.headersSent) return;
    const parsed = z
      .object({
        label: z.string().max(40).optional(),
        maxUses: z.number().int().min(1).max(50).optional(),
        hours: z.number().min(1).max(720).optional(),
      })
      .safeParse(req.body);
    if (!parsed.success) {
      fail(res, 400, "INVALID_BODY");
      return;
    }
    const invite = await invites.createInvite((req as AuthedRequest).user.id, parsed.data);
    res.json({
      ok: true,
      data: { invite, url: config.PUBLIC_ORIGIN + "/convite/" + invite.token },
    });
  })
);

api.post(
  "/admin/invites/:id/revoke",
  wrap(async (req, res) => {
    await new Promise<void>((resolve) => requireSession(req, res, () => resolve()));
    if (res.headersSent) return;
    requireAdmin(req, res, () => undefined);
    if (res.headersSent) return;
    const revoked = await invites.revokeInvite(req.params.id);
    if (!revoked) {
      fail(res, 404, "INVITE_NOT_FOUND");
      return;
    }
    res.json({ ok: true, data: { revoked: true } });
  })
);

api.get(
  "/admin/users",
  wrap(async (req, res) => {
    await new Promise<void>((resolve) => requireSession(req, res, () => resolve()));
    if (res.headersSent) return;
    requireAdmin(req, res, () => undefined);
    if (res.headersSent) return;
    const users = await prisma.user.findMany({
      orderBy: { createdAt: "asc" },
      select: {
        id: true,
        displayName: true,
        role: true,
        isActive: true,
        createdAt: true,
        lastSeenAt: true,
      },
    });
    res.json({ ok: true, data: { users } });
  })
);

api.get(
  "/ranking",
  wrap(async (req, res) => {
    await new Promise<void>((resolve) => requireSession(req, res, () => resolve()));
    if (res.headersSent) return;
    const rawGame = typeof req.query.game === "string" ? req.query.game : "";
    const game = (GAME_SLUGS as readonly string[]).includes(rawGame) ? (rawGame as GameSlug) : undefined;

    const baseWhere = game
      ? { match: { status: "FINISHED", gameSlug: game } }
      : { match: { status: "FINISHED" } };
    const winsWhere = game
      ? { match: { status: "FINISHED", gameSlug: game }, isWinner: true }
      : { match: { status: "FINISHED" }, isWinner: true };

    const [aggregate, wins] = await Promise.all([
      prisma.matchPlayer.groupBy({
        by: ["userId"],
        where: baseWhere,
        _sum: { finalScore: true },
        _count: { _all: true },
      }),
      prisma.matchPlayer.groupBy({
        by: ["userId"],
        where: winsWhere,
        _count: { _all: true },
      }),
    ]);

    const winMap = new Map<string, number>();
    for (let i = 0; i < wins.length; i += 1) winMap.set(wins[i].userId, wins[i]._count._all);

    const ids = aggregate.map((row) => row.userId);
    const users = await prisma.user.findMany({
      where: { id: { in: ids } },
      select: { id: true, displayName: true, avatarId: true },
    });
    const userMap = new Map(users.map((user) => [user.id, user]));

    const ranking = aggregate
      .map((row) => {
        const user = userMap.get(row.userId);
        return {
          userId: row.userId,
          name: user ? user.displayName : "Jogador",
          avatarId: user ? user.avatarId : "pawn-01",
          matches: row._count._all,
          wins: winMap.get(row.userId) ?? 0,
          points: row._sum.finalScore ?? 0,
        };
      })
      .sort((a, b) => b.wins - a.wins || b.points - a.points)
      .slice(0, 50);

    res.json({ ok: true, data: { ranking } });
  })
);

api.get(
  "/me/history",
  wrap(async (req, res) => {
    await new Promise<void>((resolve) => requireSession(req, res, () => resolve()));
    if (res.headersSent) return;
    const history = await prisma.matchPlayer.findMany({
      where: { userId: (req as AuthedRequest).user.id, match: { status: "FINISHED" } },
      orderBy: { match: { endedAt: "desc" } },
      take: 20,
      include: {
        match: { select: { gameSlug: true, endedAt: true, roundsTotal: true } },
      },
    });
    res.json({ ok: true, data: { history } });
  })
);

api.get(
  "/me/achievements",
  wrap(async (req, res) => {
    await new Promise<void>((resolve) => requireSession(req, res, () => resolve()));
    if (res.headersSent) return;
    const achievements = await prisma.userAchievement.findMany({
      where: { userId: (req as AuthedRequest).user.id },
      include: { achievement: true },
      orderBy: { unlockedAt: "desc" },
    });
    res.json({ ok: true, data: { achievements } });
  })
);