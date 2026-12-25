// Painel administrativo. Todas as rotas exigem sessão de administrador.
import { Router } from "express";
import { z } from "zod";
import { prisma } from "../db/client";
import { config } from "../config";
import * as invites from "../services/invite.service";
import { revokeUserSessions } from "../services/auth.service";
import { ADMIN_RESET_MINUTES, createResetLink, isMasterAccount } from "../services/account.service";
import { mailEnabled } from "../services/mail.service";
import { disconnectUser, getIo } from "../realtime/hub";
import { rooms } from "../realtime/rooms/RoomManager";
import { fail, requireAdmin, requireSession, wrap, type AuthedRequest } from "./common";

const MAX_USERS = 200;
const MAX_MATCHES = 50;
const DAY_MS = 86_400_000;

export const adminRouter = Router();
adminRouter.use(requireSession, requireAdmin);

adminRouter.get(
  "/overview",
  wrap(async (req, res) => {
    // O navegador manda a meia-noite local; sem isso, vale o dia em UTC.
    const parsed = z.coerce.date().safeParse(req.query.since);
    const valid = parsed.success && Math.abs(Date.now() - parsed.data.getTime()) < 2 * DAY_MS;
    const since = valid ? parsed.data : new Date(new Date().setUTCHours(0, 0, 0, 0));
    const [users, matchesToday] = await Promise.all([
      prisma.user.count(),
      prisma.match.count({ where: { startedAt: { gte: since } } }),
    ]);
    res.json({ ok: true, data: { users, openRooms: rooms.count(), matchesToday, emailEnabled: mailEnabled() } });
  })
);

adminRouter.get(
  "/invites",
  wrap(async (_req, res) => {
    res.json({ ok: true, data: { invites: await invites.listInvites() } });
  })
);

adminRouter.post(
  "/invites",
  wrap(async (req, res) => {
    const parsed = z
      .object({
        label: z.string().max(40).optional(),
        maxUses: z.number().int().min(1).max(50).optional(),
        hours: z.number().min(1).max(720).optional(),
      })
      .safeParse(req.body);
    if (!parsed.success) return fail(res, 400, "INVALID_BODY");
    const invite = await invites.createInvite((req as AuthedRequest).user.id, parsed.data);
    res.json({ ok: true, data: { invite, url: config.PUBLIC_ORIGIN + "/convite/" + invite.token } });
  })
);

adminRouter.post(
  "/invites/:id/revoke",
  wrap(async (req, res) => {
    if (!(await invites.revokeInvite(req.params.id))) return fail(res, 404, "INVITE_NOT_FOUND");
    res.json({ ok: true, data: { revoked: true } });
  })
);

adminRouter.get(
  "/users",
  wrap(async (req, res) => {
    const q = typeof req.query.q === "string" ? req.query.q.trim().slice(0, 100) : "";
    const where = q ? { OR: [{ displayName: { contains: q } }, { email: { contains: q } }] } : {};
    const [total, users] = await Promise.all([
      prisma.user.count({ where }),
      prisma.user.findMany({
        where,
        orderBy: { createdAt: "desc" },
        take: MAX_USERS,
        select: {
          id: true,
          displayName: true,
          email: true,
          emailVerifiedAt: true,
          mustVerifyEmail: true,
          claimedEmail: true,
          role: true,
          isActive: true,
          createdAt: true,
          lastSeenAt: true,
        },
      }),
    ]);
    const rows = users.map((user) => ({ ...user, isMaster: isMasterAccount(user) }));
    res.json({ ok: true, data: { users: rows, total } });
  })
);

/** Ações sobre outra conta: a chave mestra e a própria conta ficam protegidas. */
const targetUser = wrap(async (req, res, next) => {
  const target = await prisma.user.findUnique({ where: { id: req.params.id } });
  if (!target) return fail(res, 404, "USER_NOT_FOUND");
  if (isMasterAccount(target)) return fail(res, 409, "MASTER_ACCOUNT");
  if (target.id === (req as unknown as AuthedRequest).user.id) return fail(res, 409, "OWN_ACCOUNT");
  next();
});

adminRouter.post(
  "/users/:id/status",
  targetUser,
  wrap(async (req, res) => {
    const parsed = z.object({ isActive: z.boolean() }).safeParse(req.body);
    if (!parsed.success) return fail(res, 400, "INVALID_BODY");
    const { id } = req.params;
    await prisma.user.update({ where: { id }, data: { isActive: parsed.data.isActive } });
    if (!parsed.data.isActive) {
      await revokeUserSessions(id);
      const io = getIo();
      if (io) rooms.leave(io, id);
      disconnectUser(id);
    }
    res.json({ ok: true, data: { isActive: parsed.data.isActive } });
  })
);

adminRouter.post(
  "/users/:id/role",
  targetUser,
  wrap(async (req, res) => {
    const parsed = z.object({ role: z.enum(["ADMIN", "PLAYER"]) }).safeParse(req.body);
    if (!parsed.success) return fail(res, 400, "INVALID_BODY");
    await prisma.user.update({ where: { id: req.params.id }, data: { role: parsed.data.role } });
    res.json({ ok: true, data: { role: parsed.data.role } });
  })
);

/** Para quem não consegue receber o link: libera a entrada sem marcar o e-mail como confirmado. */
adminRouter.post(
  "/users/:id/release",
  targetUser,
  wrap(async (req, res) => {
    await prisma.user.update({ where: { id: req.params.id }, data: { mustVerifyEmail: false } });
    res.json({ ok: true, data: { released: true } });
  })
);

adminRouter.post(
  "/users/:id/reset-link",
  targetUser,
  wrap(async (req, res) => {
    res.json({ ok: true, data: await createResetLink(req.params.id, ADMIN_RESET_MINUTES) });
  })
);

adminRouter.get("/rooms", (_req, res) => {
  const list = rooms.list().map((room) => {
    const { code, gameSlug, phase, hostId, players, spectators } = room.snapshot();
    const everyone = [...players, ...spectators];
    return {
      code,
      gameSlug,
      phase,
      seatsMax: room.seatsMax,
      createdAt: new Date(room.createdAt).toISOString(),
      hostName: everyone.find((entry) => entry.userId === hostId)?.displayName ?? null,
      players: players.map(({ userId, displayName, connected }) => ({ userId, displayName, connected })),
      spectators: spectators.map(({ userId, displayName }) => ({ userId, displayName })),
    };
  });
  res.json({ ok: true, data: { rooms: list } });
});

adminRouter.post(
  "/rooms/:code/close",
  wrap(async (req, res) => {
    const io = getIo();
    const closed = io ? await rooms.close(io, req.params.code.toUpperCase(), "ADMIN_CLOSED") : false;
    if (!closed) return fail(res, 404, "ROOM_NOT_FOUND");
    res.json({ ok: true, data: { closed: true } });
  })
);

adminRouter.get(
  "/matches",
  wrap(async (_req, res) => {
    const matches = await prisma.match.findMany({
      orderBy: { startedAt: "desc" },
      take: MAX_MATCHES,
      select: {
        id: true,
        roomCode: true,
        gameSlug: true,
        status: true,
        roundsTotal: true,
        startedAt: true,
        endedAt: true,
        host: { select: { displayName: true } },
        players: {
          orderBy: { placement: "asc" },
          select: {
            finalScore: true,
            placement: true,
            isWinner: true,
            user: { select: { id: true, displayName: true } },
          },
        },
      },
    });
    res.json({ ok: true, data: { matches } });
  })
);
