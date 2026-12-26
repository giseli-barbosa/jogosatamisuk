// apps/server/src/realtime/handlers/game.handlers.ts
import type { Server, Socket } from "socket.io";
import {
  C2S,
  gameActionSchema,
  roundForceEndSchema,
  matchEndSchema,
  type PublicUser,
} from "@jogos/shared";
import { rooms } from "../rooms/RoomManager";
import { matchService } from "../../services/match.service";
import { allow } from "../rateLimit";

const ok = <T>(data: T) => ({ ok: true as const, data });
const fail = (code: string, message = "") => ({ ok: false as const, error: { code, message } });

export function registerGameHandlers(io: Server, socket: Socket): void {
  const user = socket.data.user as PublicUser;

  socket.on(C2S.GAME_ACTION, (payload: unknown, ack?: (response: unknown) => void) => {
    if (!allow(socket.id, "game", 6, 5)) return ack?.(fail("RATE_LIMITED"));
    const parsed = gameActionSchema.safeParse(payload);
    if (!parsed.success) return ack?.(fail("INVALID_BODY"));
    const room = rooms.roomOf(user.id);
    if (!room) return ack?.(fail("ROOM_NOT_FOUND"));
    if (!room.isSeated(user.id)) return ack?.(fail("NOT_SEATED", "Espectadores não jogam"));
    matchService.handleAction(io, room, user.id, parsed.data.action, ack);
  });

  socket.on(C2S.ROUND_FORCE_END, (payload: unknown, ack?: (response: unknown) => void) => {
    if (!allow(socket.id, "lobby", 4, 2)) return ack?.(fail("RATE_LIMITED"));
    const parsed = roundForceEndSchema.safeParse(payload);
    if (!parsed.success) return ack?.(fail("INVALID_BODY"));
    const room = rooms.roomOf(user.id);
    if (!room) return ack?.(fail("ROOM_NOT_FOUND"));
    if (room.hostId !== user.id) return ack?.(fail("HOST_ONLY"));
    if (!room.match) return ack?.(fail("MATCH_IN_PROGRESS", "Nenhuma partida ativa"));
    if (!matchService.forceEndRound(io, room, parsed.data)) return ack?.(fail("ROUND_OVER"));
    ack?.(ok({ ending: true }));
  });

  socket.on(C2S.MATCH_END, (payload: unknown, ack?: (response: unknown) => void) => {
    if (!allow(socket.id, "lobby", 4, 2)) return ack?.(fail("RATE_LIMITED"));
    const parsed = matchEndSchema.safeParse(payload ?? {});
    if (!parsed.success) return ack?.(fail("INVALID_BODY"));
    const room = rooms.roomOf(user.id);
    if (!room) return ack?.(fail("ROOM_NOT_FOUND"));
    if (room.hostId !== user.id) return ack?.(fail("HOST_ONLY"));
    if (!room.match) return ack?.(fail("MATCH_IN_PROGRESS", "Nenhuma partida ativa"));
    void matchService
      .endMatch(io, room, "ABORTED")
      .then(() => ack?.(ok({ ending: true })))
      .catch(() => ack?.(fail("END_FAILED", "Falha ao encerrar a partida")));
  });
}

export default registerGameHandlers;