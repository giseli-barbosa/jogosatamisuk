// apps/web/src/lib/api.ts
import type { PublicUser, GameSlug } from "@jogos/shared";

export class ApiError extends Error {
  code: string;
  status: number;
  constructor(code: string, message: string, status: number) {
    super(message);
    this.code = code;
    this.status = status;
  }
}

export interface Invite {
  id: string;
  token: string;
  label: string | null;
  maxUses: number;
  usesCount: number;
  expiresAt: string | null;
  revokedAt: string | null;
  createdAt: string;
  redemptions: { id: string; redeemedAt: string; user: { id: string; displayName: string } }[];
}

export interface AdminUser {
  id: string;
  displayName: string;
  role: "ADMIN" | "PLAYER";
  isActive: boolean;
  createdAt: string;
  lastSeenAt: string | null;
}

export interface RankingRow {
  userId: string;
  name: string;
  avatarId: string;
  matches: number;
  wins: number;
  points: number;
}

export interface HistoryRow {
  id: string;
  finalScore: number;
  placement: number;
  isWinner: boolean;
  match: { gameSlug: GameSlug; endedAt: string | null; roundsTotal: number };
}

export interface AchievementRow {
  id: string;
  unlockedAt: string;
  achievement: {
    slug: string;
    name: string;
    description: string;
    icon: string;
    tier: "BRONZE" | "SILVER" | "GOLD";
  };
}

interface Envelope<T> {
  ok: boolean;
  data?: T;
  error?: { code: string; message?: string };
}

async function request<T>(method: string, path: string, body?: unknown): Promise<T> {
  const headers: Record<string, string> = { accept: "application/json" };
  if (body !== undefined) headers["content-type"] = "application/json";

  let res: Response;
  try {
    res = await fetch(`/api/${path}`, {
      method,
      headers,
      credentials: "same-origin",
      cache: "no-store",
      body: body !== undefined ? JSON.stringify(body) : undefined,
    });
  } catch {
    throw new ApiError("NETWORK", "Falha de rede ao falar com o servidor", 0);
  }

  let payload: Envelope<T> | null = null;
  try {
    payload = (await res.json()) as Envelope<T>;
  } catch {
    payload = null;
  }

  if (!res.ok || !payload || payload.ok !== true) {
    const code = payload?.error?.code ?? "HTTP_" + String(res.status);
    const message = payload?.error?.message ?? "Erro na requisição";
    throw new ApiError(code, message, res.status);
  }
  return payload.data as T;
}

export function apiGet<T>(path: string): Promise<T> {
  return request<T>("GET", path);
}

export function apiPost<T>(path: string, body?: unknown): Promise<T> {
  return request<T>("POST", path, body ?? {});
}

export async function login(displayName: string, pin: string): Promise<PublicUser> {
  const data = await apiPost<{ user: PublicUser }>("auth/login", { displayName, pin });
  return data.user;
}

export async function redeemInvite(input: {
  token: string;
  displayName: string;
  pin: string;
  avatarId?: string;
}): Promise<PublicUser> {
  const data = await apiPost<{ user: PublicUser }>("auth/redeem", input);
  return data.user;
}

export async function logout(): Promise<void> {
  await apiPost<Record<string, never>>("auth/logout");
}

export async function getMe(): Promise<PublicUser | null> {
  try {
    const data = await apiGet<{ user: PublicUser }>("auth/me");
    return data.user;
  } catch (err) {
    if (err instanceof ApiError && err.status === 401) return null;
    throw err;
  }
}

export async function listInvites(): Promise<Invite[]> {
  const data = await apiGet<{ invites: Invite[] }>("admin/invites");
  return data.invites;
}

export async function createInvite(input: {
  label?: string;
  maxUses?: number;
  hours?: number;
}): Promise<{ invite: Invite; url: string }> {
  return apiPost<{ invite: Invite; url: string }>("admin/invites", input);
}

export async function revokeInvite(id: string): Promise<void> {
  await apiPost<Record<string, never>>(`admin/invites/${id}/revoke`);
}

export async function listUsers(): Promise<AdminUser[]> {
  const data = await apiGet<{ users: AdminUser[] }>("admin/users");
  return data.users;
}

export async function getRanking(game?: GameSlug): Promise<RankingRow[]> {
  const qs = game ? `?game=${encodeURIComponent(game)}` : "";
  const data = await apiGet<{ ranking: RankingRow[] }>(`ranking${qs}`);
  return data.ranking;
}

export async function getHistory(): Promise<HistoryRow[]> {
  const data = await apiGet<{ history: HistoryRow[] }>("me/history");
  return data.history;
}

export async function getAchievements(): Promise<AchievementRow[]> {
  const data = await apiGet<{ achievements: AchievementRow[] }>("me/achievements");
  return data.achievements;
}