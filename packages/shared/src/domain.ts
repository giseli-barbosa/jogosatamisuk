// packages/shared/src/domain.ts
import type { GameSlug, ReactionId } from "./games";

export type RoomPhase = "LOBBY" | "PLAYING" | "ROUND_REVIEW" | "ENDED";

export type RoomRole = "player" | "spectator";

export const ROOM_THEME_IDS = [
  "feltro",
  "carvalho",
  "neon",
  "oceano",
  "vinho",
  "pergaminho",
  "meia-noite",
  "floresta",
] as const;

export type RoomThemeId = (typeof ROOM_THEME_IDS)[number];

export const THEME_IDS = ROOM_THEME_IDS;

export interface PlayerSeat {
  userId: string;
  displayName: string;
  avatarId: string;
  ready: boolean;
  connected: boolean;
  score: number;
}

export interface Spectator {
  userId: string;
  displayName: string;
  avatarId: string;
}

export interface RoomSettings {
  allowSpectators: boolean;
  seatsMax: number;
  [key: string]: unknown;
}

export interface MatchSnapshot {
  matchId: string;
  roundIndex: number;
  version: number;
  state: unknown;
  deadlineAt?: number;
  totals?: Record<string, number>;
}

export interface RoomSnapshot {
  code: string;
  gameSlug: GameSlug;
  phase: RoomPhase;
  hostId: string;
  maxPlayers: number;
  themeId: RoomThemeId;
  settings: RoomSettings;
  players: PlayerSeat[];
  spectators: Spectator[];
  match: MatchSnapshot | null;
}

export interface PublicUser {
  id: string;
  displayName: string;
  avatarId: string;
  role: "ADMIN" | "PLAYER";
}

export interface AckError {
  code: string;
  message?: string;
}

export type Ack<T> = { ok: true; data: T } | { ok: false; error: AckError };

export interface LobbyUpdatedPayload {
  code: string;
  gameSlug: GameSlug;
  phase: RoomPhase;
  hostId: string;
  maxPlayers: number;
  themeId: RoomThemeId;
  settings: RoomSettings;
  players: PlayerSeat[];
  spectators: Spectator[];
  canStart: boolean;
}

export interface PresenceUpdatedPayload {
  userId: string;
  connected: boolean;
  role?: RoomRole;
  seatHeldUntil?: number;
  removed?: boolean;
}

export interface ThemeChangedPayload {
  themeId: RoomThemeId;
  byUserId: string;
  byName: string;
  ts: number;
}

export interface ReactionNewPayload {
  id: string;
  userId: string;
  displayName: string;
  reactionId: ReactionId;
  ts: number;
}

export interface RoomClosedPayload {
  reason: string;
}

export interface ErrorPayload {
  code: string;
  message?: string;
}