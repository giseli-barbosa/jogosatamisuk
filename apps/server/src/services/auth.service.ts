// apps/server/src/services/auth.service.ts
import { randomBytes, scryptSync, timingSafeEqual, createHash } from "node:crypto";
import { prisma } from "../db/client";
import { config } from "../config";

export const SESSION_COOKIE_NAME = "jogos_session";

const SCRYPT_OPTIONS = { N: 16384, r: 8, p: 1, maxmem: 64 * 1024 * 1024 };
const KEY_LENGTH = 64;
const DAY_MS = 86_400_000;
const RENEW_WINDOW_MS = 7 * DAY_MS;
const MAX_TOKEN_LENGTH = 512;
const MAX_USER_AGENT_LENGTH = 200;

export function hashPin(pin: string): string {
  const salt = randomBytes(16).toString("hex");
  const derived = scryptSync(pin, salt, KEY_LENGTH, SCRYPT_OPTIONS).toString("hex");
  return "scrypt$" + salt + "$" + derived;
}

export function verifyPin(pin: string, stored: string): boolean {
  try {
    const parts = stored.split("$");
    if (parts.length !== 3) return false;
    const algorithm = parts[0];
    const salt = parts[1];
    const expectedHex = parts[2];
    if (algorithm !== "scrypt" || salt.length === 0 || expectedHex.length === 0) return false;
    const expected = Buffer.from(expectedHex, "hex");
    if (expected.length !== KEY_LENGTH) return false;
    const candidate = scryptSync(pin, salt, KEY_LENGTH, SCRYPT_OPTIONS);
    return timingSafeEqual(candidate, expected);
  } catch {
    return false;
  }
}

function hashToken(token: string): string {
  return createHash("sha256").update(token).digest("hex");
}

export async function createSession(userId: string, userAgent?: string): Promise<{ token: string; expiresAt: Date }> {
  const token = randomBytes(32).toString("base64url");
  const expiresAt = new Date(Date.now() + config.TOKEN_TTL_DAYS * DAY_MS);
  await prisma.session.create({
    data: {
      userId,
      tokenHash: hashToken(token),
      userAgent: userAgent ? userAgent.slice(0, MAX_USER_AGENT_LENGTH) : null,
      expiresAt,
    },
  });
  return { token, expiresAt };
}

export async function sessionByToken(token?: string) {
  if (!token || token.length > MAX_TOKEN_LENGTH) return null;
  const session = await prisma.session.findUnique({
    where: { tokenHash: hashToken(token) },
    include: { user: true },
  });
  if (!session) return null;
  if (session.revokedAt) return null;
  if (session.expiresAt.getTime() <= Date.now()) return null;
  if (!session.user.isActive) return null;

  const remaining = session.expiresAt.getTime() - Date.now();
  if (remaining < RENEW_WINDOW_MS) {
    const renewed = new Date(Date.now() + config.TOKEN_TTL_DAYS * DAY_MS);
    await prisma.session.updateMany({
      where: { id: session.id, revokedAt: null },
      data: { expiresAt: renewed },
    });
    session.expiresAt = renewed;
  }
  return session;
}

export async function revokeToken(token?: string): Promise<void> {
  if (!token || token.length > MAX_TOKEN_LENGTH) return;
  await prisma.session.updateMany({
    where: { tokenHash: hashToken(token), revokedAt: null },
    data: { revokedAt: new Date() },
  });
}

export async function revokeUserSessions(userId: string): Promise<number> {
  const result = await prisma.session.updateMany({
    where: { userId, revokedAt: null },
    data: { revokedAt: new Date() },
  });
  return result.count;
}

export async function pruneExpiredSessions(): Promise<number> {
  const result = await prisma.session.deleteMany({
    where: {
      OR: [{ expiresAt: { lt: new Date() } }, { revokedAt: { not: null } }],
    },
  });
  return result.count;
}