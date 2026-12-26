// apps/server/src/http/router.ts
import { Router, json, type NextFunction, type Request, type Response } from "express";
import { z } from "zod";
import { GAME_SLUGS, type GameSlug } from "@jogos/shared";
import { prisma } from "../db/client";
import { config } from "../config";
import * as auth from "../services/auth.service";
import * as accounts from "../services/account.service";
import * as invites from "../services/invite.service";
import { mailEnabled } from "../services/mail.service";
import { computeRanking } from "../services/ranking.service";
import { disconnectSessions, disconnectUser, getIo } from "../realtime/hub";
import { rooms } from "../realtime/rooms/RoomManager";
import { adminRouter } from "./admin.router";
import {
  authLimiter,
  clearSessionCookie,
  fail,
  failKnown,
  failedLogins,
  limitByIp,
  mailByIp,
  publicUser,
  readToken,
  requireSession,
  setSessionCookie,
  wrap,
  type AuthedRequest,
} from "./common";

export const api = Router();
api.use(json({ limit: "16kb" }));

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

const avatarSchema = z.string().max(24).optional();

const accountSchema = z.object({
  displayName: accounts.displayNameSchema,
  email: accounts.emailSchema,
  password: accounts.passwordSchema,
  avatarId: avatarSchema,
});

const FIELD_ERRORS: Record<string, string> = {
  displayName: "BAD_NAME",
  email: "BAD_EMAIL",
  password: "BAD_PASSWORD",
  token: "INVITE_INVALID",
};

function failField(res: Response, error: z.ZodError): void {
  fail(res, 400, FIELD_ERRORS[String(error.issues[0]?.path[0] ?? "")] ?? "INVALID_BODY");
}

/** Conta criada: abre a sessão ou avisa que falta confirmar o e-mail. */
function sendNewAccount(res: Response, result: Awaited<ReturnType<typeof accounts.register>>): void {
  const { user, session, emailSent } = result;
  if (session) setSessionCookie(res, session.token, session.expiresAt);
  res.json({ ok: true, data: { user: publicUser(user), confirmEmail: session === null, emailSent } });
}

/** O link da sala vem em "next", o mesmo que devolve a pessoa a ela depois do cadastro. */
function hasRoomLink(next?: string): boolean {
  const code = next?.match(/^\/(?:entrar|sala)\/([a-z0-9]+)/i)?.[1];
  return code !== undefined && rooms.get(code.toUpperCase()) !== undefined;
}

/** Se dá para criar conta agora, com ou sem o link de sala em "next". */
api.get(
  "/auth/signup",
  limitByIp(60),
  wrap(async (req, res) => {
    const open = hasRoomLink(accounts.nextSchema.parse(req.query.next)) || !(await accounts.inviteOnly());
    res.json({ ok: true, data: { open } });
  })
);

api.post(
  "/auth/register",
  authLimiter,
  mailByIp,
  wrap(async (req, res) => {
    const parsed = accountSchema.extend({ next: accounts.nextSchema }).safeParse(req.body);
    if (!parsed.success) return failField(res, parsed.error);
    try {
      sendNewAccount(res, await accounts.register(parsed.data, hasRoomLink(parsed.data.next), req.headers["user-agent"]));
    } catch (error) {
      failKnown(res, error);
    }
  })
);

api.post(
  "/auth/redeem",
  // Sem mailByIp: o convite do admin já limita os usos, e numa festa todos têm o mesmo IP.
  authLimiter,
  wrap(async (req, res) => {
    const parsed = accountSchema.extend({ token: z.string().min(10).max(128) }).safeParse(req.body);
    if (!parsed.success) return failField(res, parsed.error);
    try {
      sendNewAccount(res, await invites.redeemInvite(parsed.data, req.headers["user-agent"]));
    } catch (error) {
      failKnown(res, error);
    }
  })
);

const linkToken = z.string().min(20).max(128);

api.post(
  "/auth/confirm-email/info",
  limitByIp(20),
  wrap(async (req, res) => {
    const parsed = z.object({ token: linkToken }).safeParse(req.body);
    if (!parsed.success) return fail(res, 400, "CONFIRM_INVALID");
    try {
      res.json({ ok: true, data: await accounts.describeConfirmation(parsed.data.token) });
    } catch (error) {
      failKnown(res, error);
    }
  })
);

api.post(
  "/auth/confirm-email",
  authLimiter,
  wrap(async (req, res) => {
    const parsed = z.object({ token: linkToken, password: z.string().min(1).max(128) }).safeParse(req.body);
    if (!parsed.success) {
      const badToken = parsed.error.issues.some((issue) => issue.path[0] === "token");
      return badToken ? fail(res, 400, "CONFIRM_INVALID") : fail(res, 401, "BAD_CREDENTIALS");
    }
    const { token, password } = parsed.data;
    const key = "confirm:" + token;
    if (failedLogins.blocked(key)) return fail(res, 429, "RATE_LIMITED");
    try {
      const { session } = await accounts.confirmEmail(token, password, req.headers["user-agent"]);
      if (session) setSessionCookie(res, session.token, session.expiresAt);
      res.json({ ok: true, data: { signedIn: session !== null } });
    } catch (error) {
      if ((error as { code?: unknown }).code === "BAD_CREDENTIALS") failedLogins.add(key);
      failKnown(res, error);
    }
  })
);

api.post(
  "/auth/resend-confirmation",
  authLimiter,
  mailByIp,
  wrap(async (req, res) => {
    const parsed = z.object({ email: accounts.emailSchema, next: accounts.nextSchema }).safeParse(req.body);
    if (!parsed.success) return failField(res, parsed.error);
    // Sem await: o tempo de resposta não pode revelar se o e-mail existe.
    accounts.resendVerification(parsed.data.email, parsed.data.next).catch((error) => {
      console.error("[jogos] falha ao reenviar a confirmação:", error);
    });
    res.json({ ok: true, data: {} });
  })
);

// Dois formatos: { identifier, password } (e-mail ou nome) e o antigo { displayName, pin }.
const loginSchema = z.union([
  z.object({ identifier: z.string().min(1).max(254), password: z.string().min(1).max(128) }),
  z
    .object({ displayName: z.string().min(1).max(24), pin: z.string().min(1).max(12) })
    .transform((old) => ({ identifier: old.displayName, password: old.pin })),
]);

api.post(
  "/auth/login",
  authLimiter,
  wrap(async (req, res) => {
    const parsed = loginSchema.safeParse(req.body);
    if (!parsed.success) {
      fail(res, 400, "INVALID_BODY");
      return;
    }
    const { identifier, password } = parsed.data;
    const key = "login:" + identifier.trim().toLowerCase();
    if (failedLogins.blocked(key)) {
      fail(res, 429, "RATE_LIMITED");
      return;
    }
    const user = await accounts.authenticate(identifier, password);
    if (!user) {
      failedLogins.add(key);
      fail(res, 401, "BAD_CREDENTIALS");
      return;
    }
    failedLogins.clear(key);
    // Só chega aqui quem acertou a senha, então dizer o motivo não revela contas a estranhos.
    if (!user.isActive) {
      const reason = user.deactivationReason ? " Motivo: " + user.deactivationReason : "";
      fail(res, 403, "ACCOUNT_DISABLED", "Sua conta foi desativada pelo administrador." + reason);
      return;
    }
    if (user.mustVerifyEmail) {
      fail(res, 403, "EMAIL_UNVERIFIED");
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
    const sessionId = await auth.revokeToken(readToken(req));
    if (sessionId) disconnectSessions([sessionId]);
    clearSessionCookie(res);
    res.json({ ok: true, data: {} });
  })
);

api.get("/auth/me", requireSession, (req, res) => {
  const { user, sessionExpiresAt } = req as AuthedRequest;
  // A sessão é renovada no banco; o cookie precisa acompanhar a nova validade.
  setSessionCookie(res, readToken(req) as string, sessionExpiresAt);
  res.json({ ok: true, data: { user } });
});

api.post(
  "/auth/forgot",
  authLimiter,
  mailByIp,
  wrap(async (req, res) => {
    const parsed = z.object({ email: accounts.emailSchema }).safeParse(req.body);
    if (!parsed.success) {
      fail(res, 400, "BAD_EMAIL");
      return;
    }
    // Sem await: o tempo de resposta não pode revelar se o e-mail existe.
    accounts.requestReset(parsed.data.email).catch((error) => {
      console.error("[jogos] falha ao enviar e-mail de recuperação:", error);
    });
    res.json({ ok: true, data: { emailEnabled: mailEnabled() } });
  })
);

api.post(
  "/auth/reset",
  authLimiter,
  wrap(async (req, res) => {
    const parsed = z
      .object({ token: z.string().min(20).max(128), password: accounts.passwordSchema })
      .safeParse(req.body);
    if (!parsed.success) {
      const badToken = parsed.error.issues.some((issue) => issue.path[0] === "token");
      fail(res, 400, badToken ? "RESET_INVALID" : "BAD_PASSWORD");
      return;
    }
    try {
      disconnectUser(await accounts.resetPassword(parsed.data.token, parsed.data.password));
      clearSessionCookie(res);
      res.json({ ok: true, data: {} });
    } catch (error) {
      failKnown(res, error);
    }
  })
);

api.use("/admin", adminRouter);

/** Resumo público de uma sala, para a tela do link de convite. */
api.get("/rooms/:code", limitByIp(60), (req, res) => {
  const room = rooms.get(req.params.code.toUpperCase());
  if (!room) {
    fail(res, 404, "ROOM_NOT_FOUND");
    return;
  }
  const { code, gameSlug, phase, hostId, players, spectators } = room.snapshot();
  const host = [...players, ...spectators].find((entry) => entry.userId === hostId);
  res.json({
    ok: true,
    data: {
      room: {
        code,
        gameSlug,
        phase,
        hostName: host?.displayName ?? null,
        players: players.length,
        seatsMax: room.seatsMax,
        allowSpectators: room.allowSpectators,
      },
    },
  });
});

function gameFrom(req: Request): GameSlug | undefined {
  const raw = typeof req.query.game === "string" ? req.query.game : "";
  return (GAME_SLUGS as readonly string[]).includes(raw) ? (raw as GameSlug) : undefined;
}

api.get(
  "/ranking",
  requireSession,
  wrap(async (req, res) => {
    const ranking = (await computeRanking(gameFrom(req))).slice(0, 50);
    res.json({ ok: true, data: { ranking } });
  })
);

api.use("/me", requireSession);

api.get(
  "/me/account",
  wrap(async (req, res) => {
    const user = await prisma.user.findUniqueOrThrow({ where: { id: (req as AuthedRequest).user.id } });
    res.json({
      ok: true,
      data: {
        account: {
          email: user.email,
          emailVerified: user.emailVerifiedAt !== null,
          hasPassword: user.passwordHash !== null,
          isMaster: accounts.isMasterAccount(user),
        },
      },
    });
  })
);

api.post(
  "/me/profile",
  wrap(async (req, res) => {
    const parsed = z.object({ displayName: accounts.displayNameSchema }).safeParse(req.body);
    if (!parsed.success) {
      fail(res, 400, "BAD_NAME");
      return;
    }
    try {
      const user = await accounts.rename((req as AuthedRequest).user.id, parsed.data.displayName);
      const io = getIo();
      if (io) await rooms.renameUser(io, user.id, user.displayName);
      res.json({ ok: true, data: { user: publicUser(user) } });
    } catch (error) {
      failKnown(res, error);
    }
  })
);

api.post(
  "/me/credentials",
  authLimiter,
  // Só a troca de e-mail gera mensagem para um endereço novo.
  (req, res, next) => (req.body?.email ? mailByIp(req, res, next) : next()),
  wrap(async (req, res) => {
    const parsed = z
      .object({
        current: z.string().min(1).max(128),
        email: accounts.emailSchema.optional(),
        password: accounts.passwordSchema.optional(),
      })
      .refine((body) => body.email !== undefined || body.password !== undefined)
      .safeParse(req.body);
    if (!parsed.success) {
      const field = parsed.error.issues[0]?.path[0];
      fail(res, 400, field === "email" ? "BAD_EMAIL" : field === "password" ? "BAD_PASSWORD" : "INVALID_BODY");
      return;
    }
    const { user, sessionId } = req as AuthedRequest;
    const key = "current:" + user.id;
    if (failedLogins.blocked(key)) {
      fail(res, 429, "RATE_LIMITED");
      return;
    }
    try {
      const { user: updated, pendingEmail, emailSent } = await accounts.updateCredentials(user.id, parsed.data);
      failedLogins.clear(key);
      if (parsed.data.password) disconnectSessions(await auth.revokeUserSessions(user.id, sessionId));
      res.json({
        ok: true,
        data: { email: updated.email, hasPassword: updated.passwordHash !== null, pendingEmail, emailSent },
      });
    } catch (error) {
      if ((error as { code?: unknown }).code === "BAD_CREDENTIALS") failedLogins.add(key);
      failKnown(res, error);
    }
  })
);

api.get(
  "/me/ranking",
  wrap(async (req, res) => {
    const ranking = await computeRanking(gameFrom(req));
    const index = ranking.findIndex((row) => row.userId === (req as AuthedRequest).user.id);
    const mine = index < 0 ? null : { ...ranking[index], position: index + 1, total: ranking.length };
    res.json({ ok: true, data: { mine } });
  })
);

api.get(
  "/me/history",
  wrap(async (req, res) => {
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
    const achievements = await prisma.userAchievement.findMany({
      where: { userId: (req as AuthedRequest).user.id },
      include: { achievement: true },
      orderBy: { unlockedAt: "desc" },
    });
    res.json({ ok: true, data: { achievements } });
  })
);
