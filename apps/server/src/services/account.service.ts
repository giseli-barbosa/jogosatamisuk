// Contas: cadastro, login, perfil e recuperação de senha.
import { createHash, randomBytes, timingSafeEqual } from "node:crypto";
import { z } from "zod";
import type { User } from "@prisma/client";
import { prisma } from "../db/client";
import { config } from "../config";
import { createSession, hashPin, verifyPin } from "./auth.service";
import { mailEnabled, sendPasswordReset } from "./mail.service";

const MINUTE_MS = 60_000;
const MAX_RESETS_PER_HOUR = 3;
export const ADMIN_RESET_MINUTES = 24 * 60;

export const emailSchema = z.string().trim().toLowerCase().max(254).email();
export const passwordSchema = z.string().min(8).max(128);
// "@" fica de fora para o nome nunca ser confundido com um e-mail no login.
export const displayNameSchema = z
  .string()
  .trim()
  .min(2)
  .max(24)
  .regex(/^[^@\p{Cc}\p{Cf}]+$/u);

export function serviceError(code: string, message: string): Error {
  return Object.assign(new Error(message), { code });
}

function uniqueTarget(error: unknown): string | null {
  const known = error as { code?: unknown; meta?: { target?: unknown } } | null;
  return known && known.code === "P2002" ? String(known.meta?.target ?? "") : null;
}

function rethrowUnique(error: unknown): never {
  const target = uniqueTarget(error);
  if (target === null) throw error;
  if (target.includes("email")) throw serviceError("EMAIL_TAKEN", "Este e-mail já tem uma conta");
  throw serviceError("NAME_TAKEN", "Este nome já está em uso");
}

function sha256(value: string): Buffer {
  return createHash("sha256").update(value).digest();
}

/** O nome do ADMIN_NAME é reservado: ninguém pode criar conta com ele. */
export function isReservedName(name: string): boolean {
  return name.trim().toLowerCase() === config.ADMIN_NAME.trim().toLowerCase();
}

/** Conta da chave mestra (ADMIN_NAME). Não pode ser rebaixada, desativada nem renomeada. */
export function isMasterAccount(user: { displayName: string; role: string }): boolean {
  return user.role === "ADMIN" && user.displayName === config.ADMIN_NAME;
}

function isMasterPin(secret: string): boolean {
  return timingSafeEqual(sha256(secret), sha256(config.ADMIN_PIN));
}

async function masterLogin(): Promise<User | null> {
  const existing = await prisma.user.findUnique({ where: { displayName: config.ADMIN_NAME } });
  if (!existing) {
    return prisma.user.create({
      data: { displayName: config.ADMIN_NAME, role: "ADMIN", pinHash: hashPin(config.ADMIN_PIN) },
    });
  }
  // Um jogador antigo com o mesmo nome não vira administrador por causa do .env.
  return existing.role === "ADMIN" ? existing : null;
}

// Usado quando a conta não existe, para a resposta levar o mesmo tempo.
const DUMMY_HASH = hashPin(randomBytes(16).toString("hex"));

/** Aceita e-mail ou nome, com senha ou PIN. Devolve null se algo não confere. */
export async function authenticate(identifier: string, secret: string): Promise<User | null> {
  const id = identifier.trim();
  if (id === config.ADMIN_NAME && isMasterPin(secret)) {
    const master = await masterLogin();
    if (master) return master.isActive ? master : null;
  }
  let user = id.includes("@") ? await prisma.user.findUnique({ where: { email: id.toLowerCase() } }) : null;
  user ??= await prisma.user.findUnique({ where: { displayName: id } });
  const matches = verifyPin(secret, user?.passwordHash ?? user?.pinHash ?? DUMMY_HASH);
  return user && user.isActive && matches ? user : null;
}

export async function register(
  input: { displayName: string; email: string; password: string; avatarId?: string },
  userAgent?: string
) {
  if (isReservedName(input.displayName)) throw serviceError("NAME_TAKEN", "Este nome já está em uso");
  const user = await prisma.user
    .create({
      data: {
        displayName: input.displayName,
        email: input.email,
        passwordHash: hashPin(input.password),
        avatarId: input.avatarId ?? "pawn-01",
        lastSeenAt: new Date(),
      },
    })
    .catch(rethrowUnique);
  return { user, session: await createSession(user.id, userAgent) };
}

export async function rename(userId: string, displayName: string): Promise<User> {
  const user = await prisma.user.findUniqueOrThrow({ where: { id: userId } });
  if (isMasterAccount(user)) {
    throw serviceError("MASTER_ACCOUNT", "O nome do administrador principal é definido no servidor");
  }
  if (isReservedName(displayName)) throw serviceError("NAME_TAKEN", "Este nome já está em uso");
  return prisma.user.update({ where: { id: userId }, data: { displayName } }).catch(rethrowUnique);
}

/** Troca e-mail e/ou senha, sempre conferindo a senha (ou o PIN) atual. */
export async function updateCredentials(
  userId: string,
  input: { current: string; email?: string; password?: string }
): Promise<User> {
  const user = await prisma.user.findUniqueOrThrow({ where: { id: userId } });
  const stored = user.passwordHash ?? user.pinHash;
  const ok =
    (stored !== null && verifyPin(input.current, stored)) || (isMasterAccount(user) && isMasterPin(input.current));
  if (!ok) throw serviceError("BAD_CREDENTIALS", "A senha ou o PIN atual não confere");

  const data: { email?: string; passwordHash?: string; pinHash?: null } = {};
  if (input.email) data.email = input.email;
  if (input.password) {
    // A senha substitui o PIN: deixar os dois manteria a porta mais fraca aberta.
    data.passwordHash = hashPin(input.password);
    data.pinHash = null;
  }
  const updated = await prisma.user.update({ where: { id: userId }, data }).catch(rethrowUnique);
  await invalidateResets(userId);
  return updated;
}

async function invalidateResets(userId: string): Promise<void> {
  await prisma.passwordReset.updateMany({ where: { userId, usedAt: null }, data: { usedAt: new Date() } });
}

/** Cria um link de uso único. O token vai no "#" para não aparecer em logs de acesso. */
export async function createResetLink(userId: string, minutes: number): Promise<{ url: string; expiresAt: Date }> {
  await invalidateResets(userId);
  const token = randomBytes(32).toString("base64url");
  const expiresAt = new Date(Date.now() + minutes * MINUTE_MS);
  await prisma.passwordReset.create({
    data: { userId, tokenHash: sha256(token).toString("hex"), expiresAt },
  });
  return { url: config.PUBLIC_ORIGIN + "/redefinir-senha#" + token, expiresAt };
}

/** Nunca informa se o e-mail existe. */
export async function requestReset(email: string): Promise<void> {
  const user = await prisma.user.findUnique({ where: { email } });
  if (!user || !user.isActive) return;
  if (!mailEnabled() && config.isProd) return;
  const recent = await prisma.passwordReset.count({
    where: { userId: user.id, createdAt: { gt: new Date(Date.now() - 60 * MINUTE_MS) } },
  });
  if (recent >= MAX_RESETS_PER_HOUR) return;

  const { url } = await createResetLink(user.id, config.PASSWORD_RESET_MINUTES);
  if (mailEnabled()) {
    await sendPasswordReset(email, user.displayName, url, config.PASSWORD_RESET_MINUTES);
  } else {
    console.log("[jogos] (dev, sem SMTP) link para redefinir a senha: " + url);
  }
}

export async function resetPassword(token: string, password: string): Promise<string> {
  const passwordHash = hashPin(password);
  const tokenHash = sha256(token).toString("hex");
  return prisma.$transaction(async (tx) => {
    const consumed = await tx.passwordReset.updateMany({
      where: { tokenHash, usedAt: null, expiresAt: { gt: new Date() }, user: { isActive: true } },
      data: { usedAt: new Date() },
    });
    if (consumed.count !== 1) throw serviceError("RESET_INVALID", "Link inválido, vencido ou já usado");
    const { userId } = await tx.passwordReset.findUniqueOrThrow({ where: { tokenHash } });
    await tx.user.update({ where: { id: userId }, data: { passwordHash, pinHash: null } });
    await tx.session.updateMany({ where: { userId, revokedAt: null }, data: { revokedAt: new Date() } });
    return userId;
  });
}
