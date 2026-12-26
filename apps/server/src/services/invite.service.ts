// apps/server/src/services/invite.service.ts
import { randomBytes } from "node:crypto";
import type { Prisma } from "@prisma/client";
import { prisma } from "../db/client";
import { createAccount, newAccountData, rethrowUnique, serviceError, welcomeAccount } from "./account.service";

export interface CreateInviteInput {
  label?: string;
  maxUses?: number;
  hours?: number;
}

export interface RedeemInviteInput {
  token: string;
  displayName: string;
  email: string;
  password: string;
  avatarId?: string;
}

function clamp(value: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, value));
}

export async function createInvite(db: Prisma.TransactionClient, adminId: string, input: CreateInviteInput) {
  const maxUses = clamp(Math.floor(input.maxUses ?? 1), 1, 50);
  const hours = input.hours === undefined ? undefined : clamp(input.hours, 1, 720);
  return db.invite.create({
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
  const account = newAccountData(input);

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
    const created = await createAccount(tx, account, { invitedById: invite.createdById });
    await tx.inviteRedemption.create({ data: { inviteId: invite.id, userId: created.id } });
    return created;
  }).catch(rethrowUnique);

  return welcomeAccount(user, account.email, undefined, userAgent);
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

export async function revokeInvite(db: Prisma.TransactionClient, inviteId: string): Promise<boolean> {
  const result = await db.invite.updateMany({
    where: { id: inviteId, revokedAt: null },
    data: { revokedAt: new Date() },
  });
  return result.count === 1;
}