// apps/server/src/realtime/handlers/room.handlers.ts
import type { Server, Socket } from "socket.io";
import {
  C2S,
  S2C,
  roomCreateSchema,
  roomJoinSchema,
  roomLeaveSchema,
  roomWatchSchema,
  roomSitSchema,
  type PublicUser,
  type RoomRole,
} from "@jogos/shared";
import { rooms } from "../rooms/RoomManager";
import { allow } from "../rateLimit";
import { matchService } from "../../services/match.service";
import type { Room } from "../rooms/Room";

const ok = <T>(data: T) => ({ ok: true as const, data });
const fail = (code: string, message = "") => ({ ok: false as const, error: { code, message } });

/** A pessoa joga por uma aba só: a mais nova fica e a antiga é avisada. */
function releaseOldTab(io: Server, room: Room, previous: string | null, socket: Socket): void {
  if (!previous || previous === socket.id) return;
  const old = io.sockets.sockets.get(previous);
  if (!old) return;
  old.data.otherTab = true;
  old.emit(S2C.ROOM_CLOSED, { reason: "OTHER_TAB" });
  void old.leave(room.ioRoom);
}

/** Quem pode ir direto para uma cadeira. No meio da partida, os outros entram assistindo. */
function canTakeSeat(room: Room, userId: string): boolean {
  if (room.seats.size >= room.seatsMax) return false;
  if (room.phase === "LOBBY" || !room.match) return true;
  if (room.match.kicked.has(userId)) return false;
  // Quem já jogava volta ao lugar. No treino, quem foi convidado não pode ficar do lado de fora.
  return Object.hasOwn(room.match.totals, userId) || (room.match.practice && !room.allowSpectators);
}

export function registerRoomHandlers(io: Server, socket: Socket): void {
  const user = socket.data.user as PublicUser;

  socket.on(C2S.ROOM_CREATE, (payload: unknown, ack?: (response: unknown) => void) => {
    if (!allow(socket.id, "lobby", 4, 2)) return ack?.(fail("RATE_LIMITED"));
    const parsed = roomCreateSchema.safeParse(payload);
    if (!parsed.success) return ack?.(fail("INVALID_BODY"));
    if (rooms.roomOf(user.id)) return ack?.(fail("ALREADY_IN_ROOM"));
    try {
      const room = rooms.create(parsed.data.gameSlug, user.id, parsed.data.maxPlayers, parsed.data.settings);
      room.setTheme(parsed.data.themeId ?? "feltro");
      const seat = room.addSeat(user, socket.id);
      if (!seat) return ack?.(fail("ROOM_FULL"));
      socket.data.otherTab = false;
      socket.join(room.ioRoom);
      ack?.(ok({ room: room.snapshot() }));
      rooms.broadcastLobby(io, room);
    } catch (error) {
      const code = error instanceof Error && "code" in error ? String((error as { code?: unknown }).code) : "ERROR";
      const message = error instanceof Error ? error.message : "Falha ao criar sala";
      ack?.(fail(code, message));
    }
  });

  socket.on(C2S.ROOM_JOIN, (payload: unknown, ack?: (response: unknown) => void) => {
    if (!allow(socket.id, "lobby", 4, 2)) return ack?.(fail("RATE_LIMITED"));
    const parsed = roomJoinSchema.safeParse(payload);
    if (!parsed.success) return ack?.(fail("INVALID_BODY"));
    const room = rooms.get(parsed.data.roomCode);
    if (!room) return ack?.(fail("ROOM_NOT_FOUND"));

    const mine = rooms.roomOf(user.id);
    if (mine && mine.code !== room.code) return ack?.(fail("ALREADY_IN_ROOM"));

    rooms.cancelPendingRemoval(user.id);
    const previousSocket = room.getSocketId(user.id);

    let role: RoomRole;
    if (room.isSeated(user.id)) {
      const seat = room.addSeat(user, socket.id);
      if (!seat) return ack?.(fail("ROOM_FULL"));
      role = "player";
    } else if (room.isSpectator(user.id)) {
      const entry = room.addSpectator(user, socket.id);
      if (!entry) return ack?.(fail("ROOM_FULL"));
      role = "spectator";
    } else {
      if (parsed.data.asSpectator === true || !canTakeSeat(room, user.id)) {
        if (!room.allowSpectators) {
          return ack?.(fail(room.phase !== "LOBBY" ? "MATCH_IN_PROGRESS" : "ROOM_FULL"));
        }
        const entry = room.addSpectator(user, socket.id);
        if (!entry) return ack?.(fail("ROOM_FULL"));
        role = "spectator";
      } else {
        const seat = room.addSeat(user, socket.id);
        if (!seat) return ack?.(fail("ROOM_FULL"));
        role = "player";
      }
    }

    socket.data.otherTab = false;
    releaseOldTab(io, room, previousSocket, socket);
    socket.join(room.ioRoom);
    ack?.(ok({ room: room.snapshot(), role }));
    io.to(room.ioRoom).emit(S2C.PRESENCE_UPDATED, { userId: user.id, connected: true, role });
    rooms.broadcastLobby(io, room);
    // Também para quem volta: pode ter caído antes de a rodada começar e estar fora dela.
    if (role === "player") matchService.onSeatAdded(io, room, user.id);
    if (room.match) matchService.sendSnapshot(io, room, socket);
  });

  socket.on(C2S.ROOM_LEAVE, (payload: unknown, ack?: (response: unknown) => void) => {
    const parsed = roomLeaveSchema.safeParse(payload ?? {});
    if (!parsed.success) return ack?.(fail("INVALID_BODY"));
    const current = rooms.roomOf(user.id)?.getSocketId(user.id);
    rooms.leave(io, user.id);
    // Saiu por outra aba: a que estava jogando precisa saber.
    if (current && current !== socket.id) io.to(current).emit(S2C.ROOM_CLOSED, { reason: "LEFT_ELSEWHERE" });
    ack?.(ok({ left: true }));
  });

  socket.on(C2S.ROOM_WATCH, (payload: unknown, ack?: (response: unknown) => void) => {
    if (!allow(socket.id, "lobby", 4, 2)) return ack?.(fail("RATE_LIMITED"));
    const parsed = roomWatchSchema.safeParse(payload ?? {});
    if (!parsed.success) return ack?.(fail("INVALID_BODY"));
    const room = rooms.roomOf(user.id);
    if (!room) return ack?.(fail("ROOM_NOT_FOUND"));
    if (!room.isSeated(user.id)) return ack?.(fail("NOT_SEATED"));
    if (!room.allowSpectators) return ack?.(fail("SPECTATORS_DISABLED"));

    const moved = room.watch(user.id);
    if (!moved) return ack?.(fail("SPECTATORS_DISABLED"));

    matchService.onSeatRemoved(io, room);
    io.to(room.ioRoom).emit(S2C.PRESENCE_UPDATED, {
      userId: user.id,
      connected: true,
      role: "spectator",
    });
    rooms.broadcastLobby(io, room);
    if (room.match) matchService.sendSnapshot(io, room, socket);
    ack?.(ok({ watching: true }));
  });

  socket.on(C2S.ROOM_SIT, (payload: unknown, ack?: (response: unknown) => void) => {
    if (!allow(socket.id, "lobby", 4, 2)) return ack?.(fail("RATE_LIMITED"));
    const parsed = roomSitSchema.safeParse(payload ?? {});
    if (!parsed.success) return ack?.(fail("INVALID_BODY"));
    const room = rooms.roomOf(user.id);
    if (!room) return ack?.(fail("ROOM_NOT_FOUND"));
    if (room.isSeated(user.id)) return ack?.(ok({ seated: true }));
    if (!room.isSpectator(user.id)) return ack?.(fail("NOT_SEATED"));
    if (room.seats.size >= room.seatsMax) return ack?.(fail("ROOM_FULL"));

    if (room.match?.kicked.has(user.id)) return ack?.(fail("OUT_OF_MATCH"));
    const seat = room.sit(user.id);
    if (!seat) return ack?.(fail("ROOM_FULL"));

    io.to(room.ioRoom).emit(S2C.PRESENCE_UPDATED, {
      userId: user.id,
      connected: true,
      role: "player",
    });
    rooms.broadcastLobby(io, room);
    matchService.onSeatAdded(io, room, user.id);
    ack?.(ok({ seated: true }));
  });
}