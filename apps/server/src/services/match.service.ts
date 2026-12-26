// apps/server/src/services/match.service.ts
import type { Server, Socket } from "socket.io";
import { GAME_META, S2C, type PlayerSeat } from "@jogos/shared";
import { prisma } from "../db/client";
import { registry } from "../engine/PluginRegistry";
import { makeContext } from "../engine/GameContext";
import type { GameContext, GamePlugin, RoundResult } from "../engine/GamePlugin";
import type { Room } from "../realtime/rooms/Room";
import { evaluateAchievements } from "./achievement.service";

type BoundPlugin = GamePlugin & { ctx?: GameContext };
type AnyState = Record<string, any>;

export interface StandingRow {
  userId: string;
  name: string;
  score: number;
  placement: number;
  isWinner: boolean;
}

// Tempo para ler o resultado antes da próxima rodada ou do fim da partida.
const RESULT_MS = 9000;

const ok = <T>(data: T) => ({ ok: true as const, data });
const fail = (code: string, message = "") => ({ ok: false as const, error: { code, message } });

function serviceError(code: string, message: string): Error {
  return Object.assign(new Error(message), { code });
}

function toPublicSeat(seat: {
  userId: string;
  displayName: string;
  avatarId: string;
  ready: boolean;
  connected: boolean;
  score: number;
}): PlayerSeat {
  return {
    userId: seat.userId,
    displayName: seat.displayName,
    avatarId: seat.avatarId,
    ready: seat.ready,
    connected: seat.connected,
    score: seat.score,
  };
}

class MatchService {
  private ending = new Set<string>();

  private roundsOf(room: Room): number {
    const meta = GAME_META[room.gameSlug];
    const raw = Number(room.settings.rounds ?? meta.defaults.rounds ?? 3);
    return Number.isFinite(raw) && raw > 0 ? Math.floor(raw) : 3;
  }

  private pluginOf(room: Room): BoundPlugin | null {
    if (room.match && room.match.plugin) return room.match.plugin as BoundPlugin;
    return null;
  }

  private bindPlugin(io: Server, room: Room): BoundPlugin {
    const base = registry.get(room.gameSlug);
    if (!base) throw serviceError("GAME_NOT_FOUND", "Plugin não registrado");
    const instance = Object.create(base) as BoundPlugin;
    instance.ctx = makeContext(room, (timerId: string) => {
      this.onTimer(io, room, timerId);
    });
    return instance;
  }

  private contextOf(io: Server, room: Room, plugin: BoundPlugin): GameContext {
    if (!plugin.ctx) {
      plugin.ctx = makeContext(room, (timerId: string) => {
        this.onTimer(io, room, timerId);
      });
    }
    return plugin.ctx;
  }

  private schedule(room: Room, id: string, ms: number, fn: () => void): void {
    const existing = room.timers.get(id);
    if (existing) clearTimeout(existing);
    const timer = setTimeout(() => {
      room.timers.delete(id);
      fn();
    }, ms);
    room.timers.set(id, timer);
  }

  private emitLobby(io: Server, room: Room): void {
    io.to(room.ioRoom).emit(S2C.LOBBY_UPDATED, room.lobbyPayload());
  }

  private payloadFor(room: Room, plugin: BoundPlugin, userId: string) {
    const match = room.match;
    if (!match) return null;
    return {
      matchId: match.matchId,
      gameSlug: room.gameSlug,
      roundIndex: match.roundIndex,
      version: room.version,
      totals: Object.assign({}, match.totals),
      state: plugin.publicState(match.state, userId),
    };
  }

  private emitState(io: Server, room: Room, event: string): void {
    const match = room.match;
    const plugin = this.pluginOf(room);
    if (!match || !plugin) return;
    const seats = Array.from(room.seats.values());
    for (let i = 0; i < seats.length; i += 1) {
      const seat = seats[i];
      if (!seat.socketId) continue;
      const payload = this.payloadFor(room, plugin, seat.userId);
      if (payload) io.to(seat.socketId).emit(event, payload);
    }
    const spectators = Array.from(room.spectators.values());
    for (let i = 0; i < spectators.length; i += 1) {
      const entry = spectators[i];
      if (!entry.socketId) continue;
      const payload = this.payloadFor(room, plugin, entry.userId);
      if (payload) io.to(entry.socketId).emit(event, payload);
    }
  }

  sendSnapshot(io: Server, room: Room, socket: Socket): void {
    const plugin = this.pluginOf(room);
    if (!room.match || !plugin) return;
    const userId = String(socket.data.user?.id ?? "");
    const payload = this.payloadFor(room, plugin, userId);
    if (payload) socket.emit(S2C.GAME_STATE, payload);
  }

  async start(io: Server, room: Room): Promise<string> {
    if (room.phase === "PLAYING") throw serviceError("MATCH_IN_PROGRESS", "Já existe partida em andamento");
    const connected = room.connectedSeats();
    const meta = GAME_META[room.gameSlug];
    if (connected.length < meta.minPlayers) {
      throw serviceError("NOT_READY", "Jogadores insuficientes para iniciar");
    }
    const plugin = this.bindPlugin(io, room);
    const match = await prisma.match.create({
      data: {
        roomCode: room.code,
        gameSlug: room.gameSlug,
        hostId: room.hostId,
        settingsJson: JSON.stringify(room.settings),
        players: { create: connected.map((seat) => ({ userId: seat.userId })) },
      },
    });
    const totals: Record<string, number> = {};
    for (let i = 0; i < connected.length; i += 1) totals[connected[i].userId] = 0;
    room.match = { matchId: match.id, roundIndex: 0, state: null, totals, plugin };
    room.phase = "PLAYING";
    room.version = 0;
    const seats = Array.from(room.seats.values());
    for (let i = 0; i < seats.length; i += 1) {
      seats[i].ready = false;
      seats[i].score = 0;
    }
    this.startRound(io, room);
    this.emitLobby(io, room);
    return match.id;
  }

  private startRound(io: Server, room: Room): void {
    const match = room.match;
    const plugin = this.pluginOf(room);
    if (!match || !plugin) return;
    room.clearTimers();
    match.roundIndex += 1;
    const seats = room.connectedSeats().map(toPublicSeat);
    const ctx = this.contextOf(io, room, plugin);
    match.state = plugin.init(ctx, seats, room.settings, match.roundIndex, Date.now());
    room.version += 1;
    this.emitState(io, room, S2C.GAME_STARTED);
  }

  handleAction(
    io: Server,
    room: Room,
    userId: string,
    action: { type: string; [key: string]: unknown },
    ack?: (response: unknown) => void
  ): void {
    const match = room.match;
    if (!match || room.phase !== "PLAYING") {
      ack?.(fail("MATCH_IN_PROGRESS", "Nenhuma partida ativa"));
      return;
    }
    if (!room.isSeated(userId)) {
      ack?.(fail("NOT_SEATED", "Espectadores não jogam"));
      return;
    }
    const plugin = this.pluginOf(room);
    if (!plugin) {
      ack?.(fail("GAME_NOT_FOUND"));
      return;
    }
    let result;
    try {
      result = plugin.applyAction(match.state, action, userId, Date.now());
    } catch {
      ack?.(fail("INVALID_ACTION", "Ação rejeitada pelo plugin"));
      return;
    }
    if (result.error) {
      ack?.(fail(result.error));
      return;
    }
    match.state = result.state;
    room.version += 1;
    ack?.(ok({ accepted: true, version: room.version }));
    this.emitState(io, room, S2C.GAME_STATE);
    if (result.roundOver) void this.endRound(io, room);
  }

  private onTimer(io: Server, room: Room, timerId: string): void {
    const match = room.match;
    const plugin = this.pluginOf(room);
    if (!match || !plugin || room.phase !== "PLAYING" || !plugin.onTimer) return;
    let result;
    try {
      result = plugin.onTimer(match.state, timerId, Date.now());
    } catch {
      return;
    }
    match.state = result.state;
    room.version += 1;
    this.emitState(io, room, S2C.GAME_STATE);
    if (result.roundOver) void this.endRound(io, room);
  }

  forceEndRound(io: Server, room: Room): void {
    const match = room.match;
    const plugin = this.pluginOf(room);
    if (!match || room.phase !== "PLAYING") return;
    if (!plugin || !plugin.onTimer) {
      void this.endRound(io, room);
      return;
    }
    let result;
    try {
      result = plugin.onTimer(match.state, "force", Date.now());
    } catch {
      void this.endRound(io, room);
      return;
    }
    match.state = result.state;
    room.version += 1;
    this.emitState(io, room, S2C.GAME_STATE);
    if (result.roundOver) void this.endRound(io, room);
  }

  private async endRound(io: Server, room: Room): Promise<void> {
    const match = room.match;
    if (!match) return;
    const guardKey = match.matchId + ":" + String(match.roundIndex);
    if (this.ending.has(guardKey)) return;
    this.ending.add(guardKey);

    room.clearTimers();
    const plugin = this.pluginOf(room);
    const result: RoundResult = (plugin ? plugin.roundResult(match.state) : null) ?? { points: {} };
    const points = result.points ?? {};
    const userIds = Object.keys(points);
    for (let i = 0; i < userIds.length; i += 1) {
      const userId = userIds[i];
      const earned = Number(points[userId]) || 0;
      match.totals[userId] = (match.totals[userId] ?? 0) + earned;
      const seat = room.seats.get(userId);
      if (seat) seat.score = match.totals[userId];
    }

    try {
      await prisma.round.create({
        data: {
          matchId: match.matchId,
          index: match.roundIndex,
          summaryJson: JSON.stringify(result.summary ?? {}),
          endedAt: new Date(),
          scores: {
            create: userIds.map((userId) => ({
              userId,
              points: Number(points[userId]) || 0,
              detailJson: JSON.stringify(result.detail ?? {}),
            })),
          },
        },
      });
    } catch (error) {
      console.error("[jogos] falha ao persistir rodada:", error);
    }

    const isLast =
      match.roundIndex >= this.roundsOf(room) || (plugin ? plugin.isMatchOver(match.state) : true);
    const matchId = match.matchId;
    const totals = Object.keys(match.totals).map((userId) => ({
      userId,
      score: match.totals[userId],
    }));

    io.to(room.ioRoom).emit(S2C.ROUND_ENDED, {
      roundIndex: match.roundIndex,
      results: userIds.map((userId) => ({
        userId,
        points: Number(points[userId]) || 0,
        detail: result.detail ?? {},
      })),
      totals,
      nextRound: isLast ? null : { index: match.roundIndex + 1, startsAt: Date.now() + RESULT_MS },
    });

    if (isLast) {
      this.schedule(room, "match-end", RESULT_MS, () => {
        if (room.match && room.match.matchId === matchId) void this.endMatch(io, room, "FINISHED");
      });
    } else {
      this.schedule(room, "round-gap", RESULT_MS, () => {
        if (room.match && room.match.matchId === matchId) this.startRound(io, room);
      });
    }
    this.emitLobby(io, room);
  }

  async endMatch(io: Server, room: Room, status: "FINISHED" | "ABORTED"): Promise<void> {
    const match = room.match;
    if (!match) return;
    room.clearTimers();

    const standings: StandingRow[] = Object.keys(match.totals)
      .map((userId) => {
        const seat = room.seats.get(userId);
        return {
          userId,
          name: seat ? seat.displayName : "Jogador",
          score: match.totals[userId],
          placement: 0,
          isWinner: false,
        };
      })
      .sort((a, b) => b.score - a.score)
      .map((row, index) => ({
        userId: row.userId,
        name: row.name,
        score: row.score,
        placement: index + 1,
        isWinner: index === 0 && status === "FINISHED",
      }));

    const matchId = match.matchId;
    const roundIndex = match.roundIndex;

    try {
      await prisma.$transaction(async (tx) => {
        await tx.match.update({
          where: { id: matchId },
          data: { status, endedAt: new Date(), roundsTotal: roundIndex },
        });
        for (let i = 0; i < standings.length; i += 1) {
          const row = standings[i];
          // upsert: quem sentou com a partida em andamento ainda não tem registro.
          const data = { finalScore: row.score, placement: row.placement, isWinner: row.isWinner };
          await tx.matchPlayer.upsert({
            where: { matchId_userId: { matchId, userId: row.userId } },
            update: data,
            create: { matchId, userId: row.userId, ...data },
          });
        }
      });
    } catch (error) {
      console.error("[jogos] falha ao persistir partida:", error);
    }

    let achievements: { userId: string; slug: string }[] = [];
    if (status === "FINISHED") {
      try {
        achievements = await evaluateAchievements(matchId, room, standings);
      } catch (error) {
        console.error("[jogos] falha ao avaliar conquistas:", error);
      }
    }

    io.to(room.ioRoom).emit(S2C.MATCH_ENDED, {
      matchId,
      standings,
      mvpUserId: standings.length > 0 ? standings[0].userId : null,
      achievements,
    });

    room.match = null;
    room.phase = "LOBBY";
    room.version = 0;
    const seats = Array.from(room.seats.values());
    for (let i = 0; i < seats.length; i += 1) {
      seats[i].ready = false;
      seats[i].score = 0;
    }
    const keys = Array.from(this.ending.values());
    for (let i = 0; i < keys.length; i += 1) {
      if (keys[i].startsWith(matchId + ":")) this.ending.delete(keys[i]);
    }
    this.emitLobby(io, room);
  }

  /** Avisa o jogo de quem está na mesa e conectado. */
  syncPresence(io: Server, room: Room): void {
    const match = room.match;
    const plugin = this.pluginOf(room);
    if (!match || !plugin || room.phase !== "PLAYING" || !plugin.onPresence) return;
    const result = plugin.onPresence(match.state, Array.from(room.seats.values()).map(toPublicSeat), Date.now());
    match.state = result.state;
    room.version += 1;
    this.emitState(io, room, S2C.GAME_STATE);
    if (result.roundOver) void this.endRound(io, room);
  }

  onSeatRemoved(io: Server, room: Room, userId: string): void {
    const match = room.match;
    if (!match) return;
    if (room.connectedSeats().length === 0) {
      void this.endMatch(io, room, "ABORTED");
      return;
    }
    this.syncPresence(io, room);
    const state = match.state as unknown as AnyState;
    if (!state || !Array.isArray(state.turnOrder)) return;
    const index = state.turnOrder.indexOf(userId);
    if (index < 0) return;

    const wasCurrentTurn = index === state.turnIdx;
    state.turnOrder.splice(index, 1);
    if (state.turnOrder.length === 0) {
      void this.endMatch(io, room, "ABORTED");
      return;
    }
    if (wasCurrentTurn) {
      state.turnIdx = state.turnIdx % state.turnOrder.length;
      const seconds = Number(state.turnSeconds) || 30;
      state.deadlineAt = Date.now() + seconds * 1000;
      const plugin = this.pluginOf(room);
      if (plugin && plugin.ctx) plugin.ctx.setTimer(seconds * 1000, "turn");
    } else if (index < state.turnIdx) {
      state.turnIdx -= 1;
    }
    if (state.turnIdx >= state.turnOrder.length) state.turnIdx = 0;
    room.version += 1;
    this.emitState(io, room, S2C.GAME_STATE);
  }

  onSeatAdded(io: Server, room: Room, userId: string): void {
    const match = room.match;
    if (!match) return;
    const seat = room.seats.get(userId);
    if (!seat) return;
    if (match.totals[userId] === undefined) match.totals[userId] = 0;
    seat.score = match.totals[userId];

    const state = match.state as unknown as AnyState;
    if (state && Array.isArray(state.turnOrder) && !state.turnOrder.includes(userId)) {
      state.turnOrder.push(userId);
      if (state.game === "memoria") {
        state.pairsBy[userId] = 0;
        state.bonusBy[userId] = 0;
        state.streakBy[userId] = 0;
        state.bestStreak[userId] = 0;
      }
      if (state.game === "forca") {
        state.correctBy[userId] = 0;
      }
    }
    this.syncPresence(io, room);
    room.version += 1;
    this.emitState(io, room, S2C.GAME_STATE);
  }
}

export const matchService = new MatchService();
export default matchService;