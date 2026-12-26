// Painel administrativo. Todas as rotas exigem sessão de administrador.
import { Router } from "express";
import { z } from "zod";
import type { User } from "@prisma/client";
import { prisma } from "../db/client";
import { config } from "../config";
import * as invites from "../services/invite.service";
import { logAction } from "../services/action.service";
import { revokeUserSessions } from "../services/auth.service";
import { ADMIN_RESET_MINUTES, createResetLink, isMasterAccount, setInviteOnly } from "../services/account.service";
import { mailEnabled } from "../services/mail.service";
import { disconnectUser, getIo } from "../realtime/hub";
import { rooms } from "../realtime/rooms/RoomManager";
import { fail, requireAdmin, requireSession, wrap, type AuthedRequest } from "./common";

const MAX_USERS = 200;
const MAX_MATCHES = 50;
const ACTIONS_PER_PAGE = 50;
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
    const { user } = req as AuthedRequest;
    const invite = await prisma.$transaction(async (tx) => {
      const created = await invites.createInvite(tx, user.id, parsed.data);
      const detail = `usos: ${created.maxUses}` + (parsed.data.hours ? `, validade: ${parsed.data.hours} h` : "");
      await logAction(tx, user, "INVITE_CREATED", { id: created.id, label: created.label, detail });
      return created;
    });
    res.json({ ok: true, data: { invite, url: config.PUBLIC_ORIGIN + "/convite/" + invite.token } });
  })
);

adminRouter.post(
  "/invites/:id/revoke",
  wrap(async (req, res) => {
    const { id } = req.params;
    const revoked = await prisma.$transaction(async (tx) => {
      if (!(await invites.revokeInvite(tx, id))) return false;
      const { label } = await tx.invite.findUniqueOrThrow({ where: { id } });
      await logAction(tx, (req as AuthedRequest).user, "INVITE_REVOKED", { id, label });
      return true;
    });
    if (!revoked) return fail(res, 404, "INVITE_NOT_FOUND");
    res.json({ ok: true, data: { revoked: true } });
  })
);

adminRouter.post(
  "/invite-only",
  wrap(async (req, res) => {
    const parsed = z.object({ enabled: z.boolean() }).safeParse(req.body);
    if (!parsed.success) return fail(res, 400, "INVALID_BODY");
    const { enabled } = parsed.data;
    await prisma.$transaction(async (tx) => {
      await setInviteOnly(tx, enabled);
      await logAction(tx, (req as AuthedRequest).user, enabled ? "SIGNUP_CLOSED" : "SIGNUP_OPENED");
    });
    res.json({ ok: true, data: { enabled } });
  })
);

adminRouter.get(
  "/actions",
  wrap(async (req, res) => {
    const page = z.coerce.number().int().min(1).max(100_000).catch(1).parse(req.query.page);
    const [total, actions] = await Promise.all([
      prisma.adminAction.count(),
      prisma.adminAction.findMany({
        orderBy: [{ createdAt: "desc" }, { id: "desc" }],
        skip: (page - 1) * ACTIONS_PER_PAGE,
        take: ACTIONS_PER_PAGE,
        select: { id: true, actorName: true, action: true, targetName: true, detail: true, createdAt: true },
      }),
    ]);
    res.json({ ok: true, data: { actions, pages: Math.max(1, Math.ceil(total / ACTIONS_PER_PAGE)) } });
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
          deactivationReason: true,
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
  res.locals.target = target;
  next();
});

adminRouter.post(
  "/users/:id/status",
  targetUser,
  wrap(async (req, res) => {
    const parsed = z
      .object({ isActive: z.boolean(), reason: z.string().trim().max(200).optional() })
      .safeParse(req.body);
    if (!parsed.success) return fail(res, 400, "INVALID_BODY");
    const { id, displayName: name } = res.locals.target as User;
    const { isActive } = parsed.data;
    const reason = isActive ? null : parsed.data.reason || null;
    await prisma.$transaction(async (tx) => {
      const { count } = await tx.user.updateMany({
        where: { id, isActive: !isActive },
        data: { isActive, deactivationReason: reason },
      });
      // Já estava assim: o motivo guardado fica e não há o que registrar.
      if (count === 0) return;
      const action = isActive ? "USER_ACTIVATED" : "USER_DEACTIVATED";
      await logAction(tx, (req as AuthedRequest).user, action, { id, name, detail: reason });
    });
    if (!isActive) {
      await revokeUserSessions(id);
      const io = getIo();
      if (io) rooms.leave(io, id);
      disconnectUser(id);
    }
    res.json({ ok: true, data: { isActive } });
  })
);

adminRouter.post(
  "/users/:id/role",
  targetUser,
  wrap(async (req, res) => {
    const parsed = z.object({ role: z.enum(["ADMIN", "PLAYER"]) }).safeParse(req.body);
    if (!parsed.success) return fail(res, 400, "INVALID_BODY");
    const { id, displayName: name } = res.locals.target as User;
    const { role } = parsed.data;
    await prisma.$transaction(async (tx) => {
      await tx.user.update({ where: { id }, data: { role } });
      const action = role === "ADMIN" ? "USER_PROMOTED" : "USER_DEMOTED";
      await logAction(tx, (req as AuthedRequest).user, action, { id, name });
    });
    res.json({ ok: true, data: { role } });
  })
);

/** Para quem não consegue receber o link: libera a entrada sem marcar o e-mail como confirmado. */
adminRouter.post(
  "/users/:id/release",
  targetUser,
  wrap(async (req, res) => {
    const { id, displayName: name } = res.locals.target as User;
    await prisma.$transaction(async (tx) => {
      await tx.user.update({ where: { id }, data: { mustVerifyEmail: false } });
      await logAction(tx, (req as AuthedRequest).user, "USER_RELEASED", { id, name });
    });
    res.json({ ok: true, data: { released: true } });
  })
);

adminRouter.post(
  "/users/:id/reset-link",
  targetUser,
  wrap(async (req, res) => {
    const { id, displayName: name } = res.locals.target as User;
    const link = await prisma.$transaction(async (tx) => {
      await logAction(tx, (req as AuthedRequest).user, "RESET_LINK_CREATED", { id, name });
      return createResetLink(id, ADMIN_RESET_MINUTES, undefined, tx);
    });
    res.json({ ok: true, data: link });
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
    const code = req.params.code.toUpperCase();
    if (!io || !rooms.get(code)) return fail(res, 404, "ROOM_NOT_FOUND");
    // Antes de fechar: a sala vive na memória, e o que não der para registrar não acontece.
    await logAction(prisma, (req as AuthedRequest).user, "ROOM_CLOSED", { name: code });
    await rooms.close(io, code, "ADMIN_CLOSED");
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
