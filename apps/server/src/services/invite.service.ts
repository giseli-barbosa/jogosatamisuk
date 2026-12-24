// apps/server/src/services/invite.service.ts
import { randomBytes } from "node:crypto";
import { prisma } from "../db/client";
import { hashPin, createSession } from "./auth.service";
import { displayNameSchema, isReservedName } from "./account.service";

export interface CreateInviteInput {
  label?: string;
  maxUses?: number;
  hours?: number;
}

export interface RedeemInviteInput {
  token: string;
  displayName: string;
  avatarId?: string;
  pin: string;
}

function serviceError(code: string, message: string): Error {
  return Object.assign(new Error(message), { code });
}

function errorCode(error: unknown): string {
  if (typeof error === "object" && error !== null && "code" in error) {
    const value = (error as { code?: unknown }).code;
    return typeof value === "string" ? value : "";
  }
  return "";
}

function clamp(value: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, value));
}

export async function createInvite(adminId: string, input: CreateInviteInput) {
  const maxUses = clamp(Math.floor(input.maxUses ?? 1), 1, 50);
  const hours = input.hours === undefined ? undefined : clamp(input.hours, 1, 720);
  return prisma.invite.create({
    data: {
      token: randomBytes(24).toString("base64url"),
      label: input.label ? input.label.slice(0, 40) : null,
      maxUses,
      expiresAt: hours === undefined ? null : new Date(Date.now() + hours * 3600_000),
      createdById: adminId,
    },
  });
}

export async function redeemInvite(input: RedeemInviteInput, userAgent?: string) {
  const invite = await prisma.invite.findUnique({ where: { token: input.token } });
  if (!invite) throw serviceError("INVITE_INVALID", "Convite inválido, expirado ou esgotado");

  const parsedName = displayNameSchema.safeParse(input.displayName);
  if (!parsedName.success) throw serviceError("BAD_NAME", "Nome deve ter de 2 a 24 caracteres, sem @");
  const name = parsedName.data;
  if (isReservedName(name)) throw serviceError("NAME_TAKEN", "Este nome já está em uso");
  if (input.pin.length < 4 || input.pin.length > 12) {
    throw serviceError("BAD_PIN", "PIN deve ter de 4 a 12 caracteres");
  }

  const user = await prisma.$transaction(async (tx) => {
    const consumed = await tx.invite.updateMany({
      where: {
        id: invite.id,
        revokedAt: null,
        usesCount: { lt: invite.maxUses },
        OR: [{ expiresAt: null }, { expiresAt: { gt: new Date() } }],
      },
      data: { usesCount: { increment: 1 } },
    });
    if (consumed.count !== 1) {
      throw serviceError("INVITE_INVALID", "Convite inválido, expirado ou esgotado");
    }
    try {
      const created = await tx.user.create({
        data: {
          displayName: name,
          avatarId: input.avatarId ? input.avatarId.slice(0, 24) : "pawn-01",
          pinHash: hashPin(input.pin),
          invitedById: invite.createdById,
        },
      });
      await tx.inviteRedemption.create({ data: { inviteId: invite.id, userId: created.id } });
      return created;
    } catch (error) {
      if (errorCode(error) === "P2002") {
        throw serviceError("NAME_TAKEN", "Este nome já está em uso");
      }
      throw error;
    }
  });

  const session = await createSession(user.id, userAgent);
  return { user, session };
}

export async function listInvites() {
  return prisma.invite.findMany({
    orderBy: { createdAt: "desc" },
    include: {
      redemptions: {
        orderBy: { redeemedAt: "desc" },
        include: { user: { select: { id: true, displayName: true } } },
      },
    },
  });
}

export async function revokeInvite(inviteId: string): Promise<boolean> {
  const result = await prisma.invite.updateMany({
    where: { id: inviteId, revokedAt: null },
    data: { revokedAt: new Date() },
  });
  return result.count === 1;
}