// apps/web/src/lib/api.ts
import type { PublicUser, GameSlug, RoomPhase } from "@jogos/shared";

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
  email: string | null;
  emailVerifiedAt: string | null;
  mustVerifyEmail: boolean;
  claimedEmail: string | null;
  isMaster: boolean;
  role: "ADMIN" | "PLAYER";
  isActive: boolean;
  deactivationReason: string | null;
  createdAt: string;
  lastSeenAt: string | null;
}

export interface AdminRoom {
  code: string;
  gameSlug: GameSlug;
  phase: RoomPhase;
  seatsMax: number;
  createdAt: string;
  hostName: string | null;
  players: { userId: string; displayName: string; connected: boolean }[];
  spectators: { userId: string; displayName: string }[];
}

export interface AdminMatch {
  id: string;
  roomCode: string;
  gameSlug: GameSlug;
  status: "RUNNING" | "FINISHED" | "ABORTED" | "PRACTICE";
  roundsTotal: number;
  startedAt: string;
  endedAt: string | null;
  host: { displayName: string };
  players: {
    finalScore: number;
    placement: number;
    isWinner: boolean;
    user: { id: string; displayName: string };
  }[];
}

export interface AdminOverview {
  users: number;
  openRooms: number;
  matchesToday: number;
  emailEnabled: boolean;
}

export interface AdminAction {
  id: string;
  actorName: string;
  action: string;
  targetName: string | null;
  detail: string | null;
  createdAt: string;
}

export interface Account {
  email: string | null;
  emailVerified: boolean;
  hasPassword: boolean;
  isMaster: boolean;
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

/** Aceita e-mail ou nome, com senha ou PIN. */
export async function login(identifier: string, password: string): Promise<PublicUser> {
  const data = await apiPost<{ user: PublicUser }>("auth/login", { identifier, password });
  return data.user;
}

/** confirmEmail: a conta foi criada, mas só entra depois de abrir o link enviado. */
export interface NewAccount {
  user: PublicUser;
  confirmEmail: boolean;
  emailSent: boolean;
}

export function register(input: {
  displayName: string;
  email: string;
  password: string;
  next?: string;
}): Promise<NewAccount> {
  return apiPost("auth/register", input);
}

/** Se qualquer pessoa pode criar conta, sem convite nem link de sala. */
export async function signupOpen(): Promise<boolean> {
  return (await apiGet<{ open: boolean }>("auth/signup")).open;
}

/** De quem é a conta que o link confirma. */
export function describeConfirmation(token: string): Promise<{ displayName: string }> {
  return apiPost("auth/confirm-email/info", { token });
}

export function confirmEmail(token: string, password: string): Promise<{ signedIn: boolean }> {
  return apiPost("auth/confirm-email", { token, password });
}

export async function resendConfirmation(email: string, next?: string): Promise<void> {
  await apiPost("auth/resend-confirmation", { email, next });
}

export function forgotPassword(email: string): Promise<{ emailEnabled: boolean }> {
  return apiPost("auth/forgot", { email });
}

export async function resetPassword(token: string, password: string): Promise<void> {
  await apiPost("auth/reset", { token, password });
}

export async function getAccount(): Promise<Account> {
  return (await apiGet<{ account: Account }>("me/account")).account;
}

export async function updateName(displayName: string): Promise<PublicUser> {
  return (await apiPost<{ user: PublicUser }>("me/profile", { displayName })).user;
}

export function updateCredentials(input: {
  current: string;
  email?: string;
  password?: string;
}): Promise<{ email: string | null; hasPassword: boolean; pendingEmail: string | null; emailSent: boolean }> {
  return apiPost("me/credentials", input);
}

export async function getMyRanking(): Promise<(RankingRow & { position: number; total: number }) | null> {
  return (await apiGet<{ mine: (RankingRow & { position: number; total: number }) | null }>("me/ranking")).mine;
}

export function redeemInvite(input: {
  token: string;
  displayName: string;
  email: string;
  password: string;
  avatarId?: string;
}): Promise<NewAccount> {
  return apiPost("auth/redeem", input);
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

export async function setInviteOnly(enabled: boolean): Promise<void> {
  await apiPost("admin/invite-only", { enabled });
}

export function listActions(page: number): Promise<{ actions: AdminAction[]; pages: number }> {
  return apiGet("admin/actions?page=" + page);
}

export function listUsers(query = ""): Promise<{ users: AdminUser[]; total: number }> {
  return apiGet("admin/users" + (query ? "?q=" + encodeURIComponent(query) : ""));
}

export async function setUserActive(id: string, isActive: boolean, reason?: string): Promise<void> {
  await apiPost(`admin/users/${id}/status`, { isActive, reason });
}

export async function setUserRole(id: string, role: AdminUser["role"]): Promise<void> {
  await apiPost(`admin/users/${id}/role`, { role });
}

/** Libera a entrada de quem não consegue confirmar o e-mail. */
export async function releaseUser(id: string): Promise<void> {
  await apiPost(`admin/users/${id}/release`);
}

export function createUserResetLink(id: string): Promise<{ url: string; expiresAt: string }> {
  return apiPost(`admin/users/${id}/reset-link`);
}

export function getOverview(): Promise<AdminOverview> {
  const midnight = new Date();
  midnight.setHours(0, 0, 0, 0);
  return apiGet("admin/overview?since=" + encodeURIComponent(midnight.toISOString()));
}

export async function listRooms(): Promise<AdminRoom[]> {
  return (await apiGet<{ rooms: AdminRoom[] }>("admin/rooms")).rooms;
}

export async function closeRoom(code: string): Promise<void> {
  await apiPost(`admin/rooms/${code}/close`);
}

export async function listMatches(): Promise<AdminMatch[]> {
  return (await apiGet<{ matches: AdminMatch[] }>("admin/matches")).matches;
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