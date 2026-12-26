// apps/server/src/realtime/handlers/lobby.handlers.ts
import type { Server, Socket } from "socket.io";
import {
  C2S,
  S2C,
  lobbyReadySchema,
  lobbySettingsSchema,
  lobbyKickSchema,
  lobbyPromoteSchema,
  lobbyThemeSchema,
  gameStartSchema,
  matchRestartSchema,
  type PublicUser,
} from "@jogos/shared";
import { rooms } from "../rooms/RoomManager";
import { matchService } from "../../services/match.service";
import { allow } from "../rateLimit";
import type { Room } from "../rooms/Room";

const ok = <T>(data: T) => ({ ok: true as const, data });
const fail = (code: string, message = "") => ({ ok: false as const, error: { code, message } });

function evictSpectators(io: Server, room: Room): void {
  const entries = Array.from(room.spectators.values());
  for (let i = 0; i < entries.length; i += 1) {
    const entry = entries[i];
    if (entry.socketId) {
      const target = io.sockets.sockets.get(entry.socketId);
      if (target) {
        target.emit(S2C.ROOM_CLOSED, { reason: "SPECTATORS_DISABLED" });
        target.leave(room.ioRoom);
      }
    }
    room.removeSpectator(entry.userId);
    io.to(room.ioRoom).emit(S2C.PRESENCE_UPDATED, {
      userId: entry.userId,
      connected: false,
      removed: true,
    });
  }
}

function startError(error: unknown) {
  const code = error instanceof Error && "code" in error ? String(error.code) : "START_FAILED";
  // Erro sem código nosso é do banco: a mensagem dele não interessa a quem joga.
  const ours = ["MATCH_IN_PROGRESS", "NOT_READY", "SOLO_CONFIRM", "GAME_NOT_FOUND"].includes(code);
  if (!ours) console.error("[jogos] falha ao iniciar partida:", error);
  return ours ? fail(code, (error as Error).message) : fail("START_FAILED", "Não foi possível iniciar a partida.");
}

export function registerLobbyHandlers(io: Server, socket: Socket): void {
  const user = socket.data.user as PublicUser;
  const myRoom = (): Room | undefined => rooms.roomOf(user.id);

  socket.on(C2S.LOBBY_READY, (payload: unknown, ack?: (response: unknown) => void) => {
    if (!allow(socket.id, "lobby", 4, 2)) return ack?.(fail("RATE_LIMITED"));
    const parsed = lobbyReadySchema.safeParse(payload);
    const room = myRoom();
    if (!parsed.success || !room) return ack?.(fail("INVALID_BODY"));
    const seat = room.seats.get(user.id);
    if (!seat) return ack?.(fail("NOT_SEATED"));
    seat.ready = parsed.data.ready;
    ack?.(ok({ ready: seat.ready }));
    rooms.broadcastLobby(io, room);
  });

  socket.on(C2S.LOBBY_SETTINGS, (payload: unknown, ack?: (response: unknown) => void) => {
    // Limite próprio: arrastar um controle manda várias mudanças seguidas.
    if (!allow(socket.id, "settings", 12, 8)) return ack?.(fail("RATE_LIMITED"));
    const parsed = lobbySettingsSchema.safeParse(payload);
    const room = myRoom();
    if (!parsed.success || !room) return ack?.(fail("INVALID_BODY"));
    if (room.hostId !== user.id) return ack?.(fail("HOST_ONLY"));
    if (room.phase !== "LOBBY" || room.starting) {
      return ack?.(fail("MATCH_IN_PROGRESS", "As regras só mudam entre uma partida e outra."));
    }

    const requested = parsed.data.settings;
    if (requested.allowSpectators === false && room.isSpectator(user.id)) {
      return ack?.(fail("HOST_WATCHING", "Sente-se à mesa antes de desativar os espectadores."));
    }
    if (!room.setSettings(requested)) {
      return ack?.(fail("SEATS_BELOW_OCCUPIED", "Há mais jogadores sentados do que o novo limite."));
    }
    if (!room.allowSpectators) evictSpectators(io, room);

    // A sala vem antes da resposta, para a tela de quem mudou nunca piscar com o valor antigo.
    rooms.broadcastLobby(io, room);
    ack?.(ok({ settings: room.settings }));
  });

  socket.on(C2S.LOBBY_KICK, (payload: unknown, ack?: (response: unknown) => void) => {
    if (!allow(socket.id, "lobby", 4, 2)) return ack?.(fail("RATE_LIMITED"));
    const parsed = lobbyKickSchema.safeParse(payload);
    const room = myRoom();
    if (!parsed.success || !room) return ack?.(fail("INVALID_BODY"));
    if (room.hostId !== user.id) return ack?.(fail("HOST_ONLY"));
    const targetId = parsed.data.userId;
    if (targetId === user.id) return ack?.(fail("INVALID_BODY"));
    if (!room.hasParticipant(targetId)) return ack?.(fail("NOT_SEATED"));

    const wasSeated = room.isSeated(targetId);
    const targetSocketId = room.getSocketId(targetId);
    if (targetSocketId) {
      const target = io.sockets.sockets.get(targetSocketId);
      if (target) {
        target.emit(S2C.ROOM_CLOSED, { reason: "KICKED" });
        target.leave(room.ioRoom);
      }
    }
    room.removeParticipant(targetId);
    room.match?.kicked.add(targetId);
    io.to(room.ioRoom).emit(S2C.PRESENCE_UPDATED, {
      userId: targetId,
      connected: false,
      removed: true,
    });
    if (wasSeated) matchService.onSeatRemoved(io, room);
    ack?.(ok({ kicked: true }));
    rooms.broadcastLobby(io, room);
  });

  socket.on(C2S.LOBBY_PROMOTE, (payload: unknown, ack?: (response: unknown) => void) => {
    if (!allow(socket.id, "lobby", 4, 2)) return ack?.(fail("RATE_LIMITED"));
    const parsed = lobbyPromoteSchema.safeParse(payload);
    const room = myRoom();
    if (!parsed.success || !room) return ack?.(fail("INVALID_BODY"));
    if (room.hostId !== user.id) return ack?.(fail("HOST_ONLY"));
    const targetId = parsed.data.userId;
    if (!room.isSpectator(targetId)) return ack?.(fail("NOT_SPECTATOR"));
    if (!room.getSocketId(targetId)) return ack?.(fail("NOT_CONNECTED", "Essa pessoa está sem conexão agora."));
    if (room.seats.size >= room.seatsMax) return ack?.(fail("ROOM_FULL"));

    const seat = room.sit(targetId);
    if (!seat) return ack?.(fail("ROOM_FULL"));
    room.match?.kicked.delete(targetId);

    io.to(room.ioRoom).emit(S2C.PRESENCE_UPDATED, {
      userId: targetId,
      connected: true,
      role: "player",
    });
    matchService.onSeatAdded(io, room, targetId);
    ack?.(ok({ promoted: true }));
    rooms.broadcastLobby(io, room);
  });

  socket.on(C2S.LOBBY_THEME, (payload: unknown, ack?: (response: unknown) => void) => {
    if (!allow(socket.id, "theme", 3, 1)) return ack?.(fail("RATE_LIMITED"));
    const parsed = lobbyThemeSchema.safeParse(payload);
    const room = myRoom();
    if (!parsed.success || !room) return ack?.(fail("INVALID_BODY"));
    if (room.hostId !== user.id) return ack?.(fail("HOST_ONLY"));

    room.setTheme(parsed.data.themeId);
    io.to(room.ioRoom).emit(S2C.THEME_CHANGED, {
      themeId: room.themeId,
      byUserId: user.id,
      byName: user.displayName,
      ts: Date.now(),
    });
    ack?.(ok({ themeId: room.themeId }));
    rooms.broadcastLobby(io, room);
  });

  socket.on(C2S.GAME_START, async (payload: unknown, ack?: (response: unknown) => void) => {
    if (!allow(socket.id, "lobby", 4, 2)) return ack?.(fail("RATE_LIMITED"));
    const parsed = gameStartSchema.safeParse(payload ?? {});
    const room = myRoom();
    if (!parsed.success || !room) return ack?.(fail("INVALID_BODY"));
    if (room.hostId !== user.id) return ack?.(fail("HOST_ONLY"));
    if (!room.canStart()) {
      const busy = room.phase !== "LOBBY" || room.starting;
      return ack?.(busy ? fail("MATCH_IN_PROGRESS", "A partida já começou.") : fail("NOT_READY", "Falta alguém se marcar como pronto."));
    }
    try {
      ack?.(ok({ matchId: await matchService.start(io, room, parsed.data.solo === true) }));
    } catch (error) {
      ack?.(startError(error));
    }
  });

  socket.on(C2S.MATCH_RESTART, async (payload: unknown, ack?: (response: unknown) => void) => {
    if (!allow(socket.id, "lobby", 4, 2)) return ack?.(fail("RATE_LIMITED"));
    const parsed = matchRestartSchema.safeParse(payload ?? {});
    const room = myRoom();
    if (!parsed.success || !room) return ack?.(fail("INVALID_BODY"));
    if (room.hostId !== user.id) return ack?.(fail("HOST_ONLY"));
    try {
      ack?.(ok({ matchId: await matchService.start(io, room, parsed.data.solo === true) }));
    } catch (error) {
      ack?.(startError(error));
    }
  });
}