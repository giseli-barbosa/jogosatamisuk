// apps/server/src/realtime/rooms/RoomManager.ts
import { randomInt } from "node:crypto";
import type { Server, Socket } from "socket.io";
import {
  DEFAULT_ROOM_SETTINGS,
  GAME_META,
  ROOM_CODE_ALPHABET,
  ROOM_CODE_LENGTH,
  S2C,
  type GameSlug,
  type RoomThemeId,
} from "@jogos/shared";
import { config } from "../../config";
import { userChannel } from "../hub";
import { matchService } from "../../services/match.service";
import { Room } from "./Room";

function clamp(value: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, value));
}

function toNumber(value: unknown, fallback: number): number {
  const parsed = Number(value);
  return Number.isFinite(parsed) ? parsed : fallback;
}

function managerError(code: string, message: string): Error {
  return Object.assign(new Error(message), { code });
}

class RoomManager {
  private rooms = new Map<string, Room>();
  private pending = new Map<string, NodeJS.Timeout>();
  private gcTimer: NodeJS.Timeout | null = null;

  private get seatTtlMs(): number {
    return config.SEAT_TTL_SECONDS * 1000;
  }

  private get emptyTtlMs(): number {
    return config.ROOM_EMPTY_TTL_SECONDS * 1000;
  }

  newCode(): string {
    for (let attempt = 0; attempt < 64; attempt += 1) {
      let code = "";
      for (let i = 0; i < ROOM_CODE_LENGTH; i += 1) {
        code += ROOM_CODE_ALPHABET[randomInt(ROOM_CODE_ALPHABET.length)];
      }
      if (!this.rooms.has(code)) return code;
    }
    throw managerError("ROOM_LIMIT", "Não foi possível gerar um código de sala livre");
  }

  create(
    gameSlug: GameSlug,
    hostId: string,
    maxPlayers?: number,
    settings?: Record<string, unknown>,
    themeId?: RoomThemeId
  ): Room {
    if (this.rooms.size >= config.MAX_ROOMS) {
      throw managerError("ROOM_LIMIT", "Limite de salas simultâneas atingido");
    }
    const meta = GAME_META[gameSlug];
    const incoming = settings ?? {};
    const requestedSeats = maxPlayers ?? toNumber(incoming.seatsMax, meta.maxPlayers);
    const seatsMax = clamp(Math.floor(requestedSeats), 2, Math.min(8, meta.maxPlayers));
    const allowSpectators =
      typeof incoming.allowSpectators === "boolean"
        ? incoming.allowSpectators
        : DEFAULT_ROOM_SETTINGS.allowSpectators;
    const merged = Object.assign({}, DEFAULT_ROOM_SETTINGS, meta.defaults, incoming, {
      seatsMax,
      allowSpectators,
    });
    const room = new Room(this.newCode(), gameSlug, hostId, seatsMax, merged, themeId ?? "feltro");
    this.rooms.set(room.code, room);
    return room;
  }

  get(code: string): Room | undefined {
    return this.rooms.get(code);
  }

  roomOf(userId: string): Room | undefined {
    const values = Array.from(this.rooms.values());
    for (let i = 0; i < values.length; i += 1) {
      if (values[i].hasParticipant(userId)) return values[i];
    }
    return undefined;
  }

  count(): number {
    return this.rooms.size;
  }

  list(): Room[] {
    return Array.from(this.rooms.values());
  }

  broadcastLobby(io: Server, room: Room): void {
    io.to(room.ioRoom).emit(S2C.LOBBY_UPDATED, room.lobbyPayload());
  }

  cancelPendingRemoval(userId: string): void {
    const timer = this.pending.get(userId);
    if (timer) {
      clearTimeout(timer);
      this.pending.delete(userId);
    }
  }

  private scheduleRemoval(io: Server, room: Room, userId: string, role: "player" | "spectator"): void {
    this.cancelPendingRemoval(userId);
    const code = room.code;
    const timer = setTimeout(() => {
      this.pending.delete(userId);
      const current = this.rooms.get(code);
      if (!current || !current.hasParticipant(userId)) return;

      if (role === "player") {
        const seat = current.seats.get(userId);
        if (!seat || seat.connected) return;
        current.removeSeat(userId);
        io.to(current.ioRoom).emit(S2C.PRESENCE_UPDATED, {
          userId,
          connected: false,
          removed: true,
        });
        this.broadcastLobby(io, current);
        matchService.onSeatRemoved(io, current, userId);
        return;
      }

      const spectator = current.spectators.get(userId);
      if (!spectator || spectator.connected) return;
      current.removeSpectator(userId);
      io.to(current.ioRoom).emit(S2C.PRESENCE_UPDATED, {
        userId,
        connected: false,
        removed: true,
      });
      this.broadcastLobby(io, current);
    }, this.seatTtlMs);
    this.pending.set(userId, timer);
  }

  handleDisconnect(io: Server, socket: Socket): void {
    const userId = String(socket.data.user?.id ?? "");
    if (!userId) return;
    const room = this.roomOf(userId);
    if (!room) return;

    const seat = room.seats.get(userId);
    if (seat) {
      if (seat.socketId !== socket.id) return;
      seat.connected = false;
      seat.socketId = null;
      seat.seatHeldUntil = Date.now() + this.seatTtlMs;
      io.to(room.ioRoom).emit(S2C.PRESENCE_UPDATED, {
        userId,
        connected: false,
        role: "player",
        seatHeldUntil: seat.seatHeldUntil,
      });
      this.broadcastLobby(io, room);
      matchService.syncPresence(io, room);
      this.scheduleRemoval(io, room, userId, "player");
      return;
    }

    const spectator = room.spectators.get(userId);
    if (spectator) {
      if (spectator.socketId !== socket.id) return;
      spectator.connected = false;
      spectator.socketId = null;
      io.to(room.ioRoom).emit(S2C.PRESENCE_UPDATED, {
        userId,
        connected: false,
        role: "spectator",
      });
      this.broadcastLobby(io, room);
      this.scheduleRemoval(io, room, userId, "spectator");
    }
  }

  /** Tira a pessoa da sala em que estiver (saída, desativação da conta). */
  leave(io: Server, userId: string): void {
    const room = this.roomOf(userId);
    if (!room) return;
    const wasSeated = room.isSeated(userId);
    this.cancelPendingRemoval(userId);
    room.removeParticipant(userId);
    io.in(userChannel(userId)).socketsLeave(room.ioRoom);
    io.to(room.ioRoom).emit(S2C.PRESENCE_UPDATED, { userId, connected: false, removed: true });
    this.broadcastLobby(io, room);
    if (wasSeated && room.match) matchService.onSeatRemoved(io, room, userId);
  }

  /** Atualiza o nome de quem já está conectado, sem precisar reconectar. */
  async renameUser(io: Server, userId: string, displayName: string): Promise<void> {
    const sockets = await io.in(userChannel(userId)).fetchSockets();
    for (const socket of sockets) socket.data.user.displayName = displayName;
    const room = this.roomOf(userId);
    if (!room) return;
    const entry = room.seats.get(userId) ?? room.spectators.get(userId);
    if (entry) entry.displayName = displayName;
    this.broadcastLobby(io, room);
  }

  /** Encerra a sala à força. A partida em andamento fica registrada como interrompida. */
  async close(io: Server, code: string, reason: string): Promise<boolean> {
    const room = this.rooms.get(code);
    if (!room) return false;
    this.removeRoom(code, reason);
    try {
      await matchService.endMatch(io, room, "ABORTED");
    } catch (error) {
      console.error("[jogos] falha ao encerrar a partida da sala " + code + ":", error);
    }
    room.clearTimers();
    io.to(room.ioRoom).emit(S2C.ROOM_CLOSED, { reason });
    io.in(room.ioRoom).socketsLeave(room.ioRoom);
    return true;
  }

  removeRoom(code: string, reason: string): void {
    const room = this.rooms.get(code);
    if (!room) return;
    const participants = Array.from(room.seats.keys()).concat(Array.from(room.spectators.keys()));
    for (let i = 0; i < participants.length; i += 1) {
      this.cancelPendingRemoval(participants[i]);
    }
    room.clearTimers();
    this.rooms.delete(code);
  }

  startGc(io: Server): void {
    if (this.gcTimer) clearInterval(this.gcTimer);
    this.gcTimer = setInterval(() => {
      const now = Date.now();
      const values = Array.from(this.rooms.values());
      for (let i = 0; i < values.length; i += 1) {
        const room = values[i];
        if (room.isEmpty() && now - room.lastEmptyAt > this.emptyTtlMs) {
          io.to(room.ioRoom).emit(S2C.ROOM_CLOSED, { reason: "EMPTY_TTL" });
          this.removeRoom(room.code, "EMPTY_TTL");
        }
      }
      const pendingIds = Array.from(this.pending.keys());
      for (let i = 0; i < pendingIds.length; i += 1) {
        if (!this.roomOf(pendingIds[i])) this.cancelPendingRemoval(pendingIds[i]);
      }
    }, 60_000);
    this.gcTimer.unref();
  }

  stopGc(): void {
    if (this.gcTimer) {
      clearInterval(this.gcTimer);
      this.gcTimer = null;
    }
  }

  reset(): void {
    const values = Array.from(this.rooms.values());
    for (let i = 0; i < values.length; i += 1) values[i].clearTimers();
    this.rooms.clear();
    const timers = Array.from(this.pending.values());
    for (let i = 0; i < timers.length; i += 1) clearTimeout(timers[i]);
    this.pending.clear();
  }
}

export const rooms = new RoomManager();
export default rooms;