// packages/shared/src/events.ts
import { z } from "zod";
import { GAME_SLUGS, REACTION_IDS } from "./games";
import { ROOM_THEME_IDS } from "./domain";

export const C2S = {
  ROOM_CREATE: "room:create",
  ROOM_JOIN: "room:join",
  ROOM_LEAVE: "room:leave",
  ROOM_WATCH: "room:watch",
  ROOM_SIT: "room:sit",
  LOBBY_READY: "lobby:ready",
  LOBBY_SETTINGS: "lobby:settings",
  LOBBY_KICK: "lobby:kick",
  LOBBY_PROMOTE: "lobby:promote",
  LOBBY_THEME: "lobby:theme",
  GAME_START: "game:start",
  GAME_ACTION: "game:action",
  ROUND_FORCE_END: "round:forceEnd",
  MATCH_END: "match:end",
  MATCH_RESTART: "match:restart",
  REACTION_SEND: "reaction:send",
  TIME_SYNC: "time:sync",
} as const;

export const S2C = {
  ROOM_SNAPSHOT: "room:snapshot",
  LOBBY_UPDATED: "lobby:updated",
  PRESENCE_UPDATED: "presence:updated",
  THEME_CHANGED: "theme:changed",
  GAME_STARTED: "game:started",
  GAME_STATE: "game:state",
  ROUND_ENDED: "round:ended",
  MATCH_ENDED: "match:ended",
  REACTION_NEW: "reaction:new",
  ROOM_CLOSED: "room:closed",
  ERROR: "error",
} as const;

export const emptyPayloadSchema = z.object({});

export const roomCreateSchema = z.object({
  gameSlug: z.enum(GAME_SLUGS),
  maxPlayers: z.number().int().min(1).max(8).optional(),
  settings: z.record(z.unknown()).optional(),
  themeId: z.enum(ROOM_THEME_IDS).optional(),
});

export const roomJoinSchema = z.object({
  roomCode: z.string().regex(/^[A-HJ-NP-Z2-9]{6}$/),
  asSpectator: z.boolean().optional(),
});

export const roomLeaveSchema = emptyPayloadSchema;
export const roomWatchSchema = emptyPayloadSchema;
export const roomSitSchema = emptyPayloadSchema;

export const lobbyReadySchema = z.object({ ready: z.boolean() });

export const lobbySettingsSchema = z.object({
  settings: z
    .object({
      allowSpectators: z.boolean().optional(),
      seatsMax: z.number().int().min(2).max(8).optional(),
    })
    .passthrough(),
});

export const lobbyKickSchema = z.object({ userId: z.string().min(1) });
export const lobbyPromoteSchema = z.object({ userId: z.string().min(1) });
export const lobbyThemeSchema = z.object({ themeId: z.enum(ROOM_THEME_IDS) });

/** `solo` confirma que a pessoa sabe que vai treinar sem oponente. */
export const gameStartSchema = z.object({ solo: z.boolean().optional() });
export const gameActionSchema = z.object({
  action: z.object({ type: z.string().min(1) }).passthrough(),
});
/** O que o anfitrião via ao pedir. Se a mesa já passou para outra rodada ou fase, o pedido não vale. */
export const roundForceEndSchema = z.object({ roundIndex: z.number().int(), phase: z.string().optional() });
export const matchEndSchema = emptyPayloadSchema;
export const matchRestartSchema = gameStartSchema;

export const reactionSchema = z.object({ reactionId: z.enum(REACTION_IDS) });
export const timeSyncSchema = z.object({ t0: z.number().optional() });

export type RoomCreatePayload = z.infer<typeof roomCreateSchema>;
export type RoomJoinPayload = z.infer<typeof roomJoinSchema>;
export type RoomLeavePayload = z.infer<typeof roomLeaveSchema>;
export type RoomWatchPayload = z.infer<typeof roomWatchSchema>;
export type RoomSitPayload = z.infer<typeof roomSitSchema>;
export type LobbyReadyPayload = z.infer<typeof lobbyReadySchema>;
export type LobbySettingsPayload = z.infer<typeof lobbySettingsSchema>;
export type LobbyKickPayload = z.infer<typeof lobbyKickSchema>;
export type LobbyPromotePayload = z.infer<typeof lobbyPromoteSchema>;
export type LobbyThemePayload = z.infer<typeof lobbyThemeSchema>;
export type GameStartPayload = z.infer<typeof gameStartSchema>;
export type GameActionPayload = z.infer<typeof gameActionSchema>;
export type RoundForceEndPayload = z.infer<typeof roundForceEndSchema>;
export type MatchEndPayload = z.infer<typeof matchEndSchema>;
export type MatchRestartPayload = z.infer<typeof matchRestartSchema>;
export type ReactionSendPayload = z.infer<typeof reactionSchema>;
export type TimeSyncPayload = z.infer<typeof timeSyncSchema>;