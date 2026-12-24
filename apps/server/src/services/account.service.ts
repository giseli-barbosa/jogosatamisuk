// Contas: cadastro, login, perfil e recuperação de senha.
import { createHash, randomBytes, timingSafeEqual } from "node:crypto";
import { setTimeout } from "node:timers/promises";
import { z } from "zod";
import type { Prisma, User } from "@prisma/client";
import { prisma } from "../db/client";
import { config } from "../config";
import { createSession, hashPin, verifyPin } from "./auth.service";
import {
  mailEnabled,
  sendEmailVerification,
  sendInBackground,
  sendPasswordChanged,
  sendPasswordReset,
  sendWelcome,
} from "./mail.service";

const MINUTE_MS = 60_000;
const MAX_EMAILS_PER_HOUR = 3;
const VERIFICATION_HOURS = 24;
// Menor que o limite de 15 s da web, para o cadastro responder mesmo com o SMTP lento.
const SEND_TIMEOUT_MS = 10_000;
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

/** Páginas para onde o link do e-mail pode levar depois de confirmar. */
export const nextSchema = z
  .string()
  .max(200)
  .regex(/^\/(entrar|sala|salao|perfil|ranking)(?![\w-])[\w\-/?=&]*$/)
  .optional()
  .catch(undefined);

function uniqueTarget(error: unknown): string | null {
  const known = error as { code?: unknown; meta?: { target?: unknown } } | null;
  return known && known.code === "P2002" ? String(known.meta?.target ?? "") : null;
}

export function rethrowUnique(error: unknown): never {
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

/**
 * Confirmar o e-mail é obrigatório sempre que dá para entregar o link. Em produção sem SMTP
 * ninguém conseguiria entrar, então o cadastro segue direto e o painel avisa o administrador.
 */
export function verificationRequired(): boolean {
  return mailEnabled() || !config.isProd;
}

/** Cria o link de confirmação e o envia. Devolve false se o envio falhou. */
export async function sendVerification(
  user: { id: string; displayName: string },
  email: string,
  next?: string
): Promise<boolean> {
  const token = randomBytes(32).toString("base64url");
  await prisma.emailVerification.create({
    data: {
      userId: user.id,
      email,
      tokenHash: sha256(token).toString("hex"),
      expiresAt: new Date(Date.now() + VERIFICATION_HOURS * 60 * MINUTE_MS),
    },
  });
  const query = next ? "?next=" + encodeURIComponent(next) : "";
  const url = config.PUBLIC_ORIGIN + "/confirmar-email" + query + "#" + token;
  if (!mailEnabled()) {
    if (!config.isProd) console.log("[jogos] (dev, sem SMTP) link para confirmar o e-mail: " + url);
    return !config.isProd;
  }
  try {
    const sending = sendEmailVerification(email, user.displayName, url, VERIFICATION_HOURS).then(() => true);
    return await Promise.race([sending, setTimeout(SEND_TIMEOUT_MS, false, { ref: false })]);
  } catch (error) {
    console.error("[jogos] falha ao enviar e-mail de confirmação:", error);
    return false;
  }
}

async function verificationLimitReached(userId: string): Promise<boolean> {
  const recent = await prisma.emailVerification.count({
    where: { userId, createdAt: { gt: new Date(Date.now() - 60 * MINUTE_MS) } },
  });
  return recent >= MAX_EMAILS_PER_HOUR;
}

/** Nunca informa se a conta existe. */
export async function resendVerification(email: string, next?: string): Promise<void> {
  const user = await prisma.user.findUnique({ where: { email } });
  if (!user || !user.isActive || user.emailVerifiedAt || (await verificationLimitReached(user.id))) return;
  await sendVerification(user, email, next);
}

/** Confirma o e-mail. Só abre sessão quando era o que faltava para uma conta nova entrar. */
export async function confirmEmail(token: string, userAgent?: string) {
  const tokenHash = sha256(token).toString("hex");
  const now = new Date();
  const { user, activated } = await prisma
    .$transaction(async (tx) => {
      const consumed = await tx.emailVerification.updateMany({
        where: { tokenHash, usedAt: null, expiresAt: { gt: now }, user: { isActive: true } },
        data: { usedAt: now },
      });
      if (consumed.count !== 1) throw serviceError("CONFIRM_INVALID", "Link inválido, vencido ou já usado");
      const row = await tx.emailVerification.findUniqueOrThrow({ where: { tokenHash }, include: { user: true } });
      const user = await tx.user.update({
        where: { id: row.userId },
        data: { email: row.email, emailVerifiedAt: now, mustVerifyEmail: false },
      });
      await invalidateLinks(tx, row.userId);
      return { user, activated: row.user.mustVerifyEmail };
    })
    .catch(rethrowUnique);
  if (!activated) return { user, session: null };
  sendInBackground(() => sendWelcome(user.email as string, user.displayName));
  await prisma.user.update({ where: { id: user.id }, data: { lastSeenAt: now } });
  return { user, session: await createSession(user.id, userAgent) };
}

/** Campos de uma conta nova com e-mail e senha, usados no cadastro e no convite de acesso. */
export function newAccountData(input: { displayName: string; email: string; password: string; avatarId?: string }) {
  if (isReservedName(input.displayName)) throw serviceError("NAME_TAKEN", "Este nome já está em uso");
  return {
    displayName: input.displayName,
    email: input.email,
    passwordHash: hashPin(input.password),
    avatarId: input.avatarId ?? "pawn-01",
    mustVerifyEmail: verificationRequired(),
  };
}

/** Depois de criar a conta: envia a confirmação ou, sem e-mail disponível, abre a sessão. */
export async function welcomeAccount(user: User, next?: string, userAgent?: string) {
  if (user.mustVerifyEmail) {
    return { user, session: null, emailSent: await sendVerification(user, user.email as string, next) };
  }
  return { user, session: await createSession(user.id, userAgent), emailSent: false };
}

export async function register(
  input: { displayName: string; email: string; password: string; avatarId?: string; next?: string },
  userAgent?: string
) {
  const user = await prisma.user.create({ data: newAccountData(input) }).catch(rethrowUnique);
  return welcomeAccount(user, input.next, userAgent);
}

export async function rename(userId: string, displayName: string): Promise<User> {
  const user = await prisma.user.findUniqueOrThrow({ where: { id: userId } });
  if (isMasterAccount(user)) {
    throw serviceError("MASTER_ACCOUNT", "O nome do administrador principal é definido no servidor");
  }
  if (isReservedName(displayName)) throw serviceError("NAME_TAKEN", "Este nome já está em uso");
  return prisma.user.update({ where: { id: userId }, data: { displayName } }).catch(rethrowUnique);
}

/**
 * Troca e-mail e/ou senha, sempre conferindo a senha (ou o PIN) atual.
 * O e-mail novo só passa a valer depois de confirmado.
 */
export async function updateCredentials(
  userId: string,
  input: { current: string; email?: string; password?: string }
): Promise<{ user: User; pendingEmail: string | null; emailSent: boolean }> {
  const user = await prisma.user.findUniqueOrThrow({ where: { id: userId } });
  const stored = user.passwordHash ?? user.pinHash;
  const ok =
    (stored !== null && verifyPin(input.current, stored)) || (isMasterAccount(user) && isMasterPin(input.current));
  if (!ok) throw serviceError("BAD_CREDENTIALS", "A senha ou o PIN atual não confere");

  const data: Prisma.UserUpdateInput = {};
  const newEmail = input.email && input.email !== user.email ? input.email : null;
  const pendingEmail = newEmail && verificationRequired() ? newEmail : null;
  if (newEmail && (await prisma.user.findUnique({ where: { email: newEmail } }))) {
    throw serviceError("EMAIL_TAKEN", "Este e-mail já tem uma conta");
  }
  if (pendingEmail && (await verificationLimitReached(userId))) {
    throw serviceError("RATE_LIMITED", "Muitos e-mails enviados. Tente mais tarde");
  }
  if (newEmail && !pendingEmail) {
    data.email = newEmail;
    data.emailVerifiedAt = null;
  }
  if (input.password) {
    // A senha substitui o PIN: deixar os dois manteria a porta mais fraca aberta.
    data.passwordHash = hashPin(input.password);
    data.pinHash = null;
  }
  const updated = await prisma.user.update({ where: { id: userId }, data }).catch(rethrowUnique);
  await invalidateLinks(prisma, userId);
  if (input.password && updated.email) {
    const to = updated.email;
    sendInBackground(() => sendPasswordChanged(to));
  }
  const emailSent = pendingEmail ? await sendVerification(updated, pendingEmail) : false;
  return { user: updated, pendingEmail, emailSent };
}

/** Links antigos de senha e de confirmação deixam de valer quando os dados de acesso mudam. */
async function invalidateLinks(db: Prisma.TransactionClient, userId: string): Promise<void> {
  const pending = { where: { userId, usedAt: null }, data: { usedAt: new Date() } };
  await db.passwordReset.updateMany(pending);
  await db.emailVerification.updateMany(pending);
}

/** Cria um link de uso único. O token vai no "#" para não aparecer em logs de acesso. */
export async function createResetLink(
  userId: string,
  minutes: number,
  sentTo?: string
): Promise<{ url: string; expiresAt: Date }> {
  await prisma.passwordReset.updateMany({ where: { userId, usedAt: null }, data: { usedAt: new Date() } });
  const token = randomBytes(32).toString("base64url");
  const expiresAt = new Date(Date.now() + minutes * MINUTE_MS);
  await prisma.passwordReset.create({
    data: { userId, email: sentTo, tokenHash: sha256(token).toString("hex"), expiresAt },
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
  if (recent >= MAX_EMAILS_PER_HOUR) return;

  const { url } = await createResetLink(user.id, config.PASSWORD_RESET_MINUTES, email);
  if (mailEnabled()) {
    await sendPasswordReset(email, user.displayName, url, config.PASSWORD_RESET_MINUTES);
  } else {
    console.log("[jogos] (dev, sem SMTP) link para redefinir a senha: " + url);
  }
}

export async function resetPassword(token: string, password: string): Promise<string> {
  const passwordHash = hashPin(password);
  const tokenHash = sha256(token).toString("hex");
  const user = await prisma.$transaction(async (tx) => {
    const consumed = await tx.passwordReset.updateMany({
      where: { tokenHash, usedAt: null, expiresAt: { gt: new Date() }, user: { isActive: true } },
      data: { usedAt: new Date() },
    });
    if (consumed.count !== 1) throw serviceError("RESET_INVALID", "Link inválido, vencido ou já usado");
    const { userId, email, user } = await tx.passwordReset.findUniqueOrThrow({
      where: { tokenHash },
      include: { user: true },
    });
    const proved = email !== null && email === user.email;
    await tx.user.update({
      where: { id: userId },
      data: {
        passwordHash,
        pinHash: null,
        ...(proved ? { emailVerifiedAt: user.emailVerifiedAt ?? new Date(), mustVerifyEmail: false } : {}),
      },
    });
    await invalidateLinks(tx, userId);
    await tx.session.updateMany({ where: { userId, revokedAt: null }, data: { revokedAt: new Date() } });
    return user;
  });
  if (user.email) {
    const to = user.email;
    sendInBackground(() => sendPasswordChanged(to));
  }
  return user.id;
}
