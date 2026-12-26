// apps/server/src/services/match.service.ts
import type { Server, Socket } from "socket.io";
import { S2C, type PlayerSeat, type RoundForceEndPayload } from "@jogos/shared";
import { prisma } from "../db/client";
import { registry } from "../engine/PluginRegistry";
import { makeContext } from "../engine/GameContext";
import type { GameContext, GamePlugin, RoundResult } from "../engine/GamePlugin";
import type { MatchRuntime, Room } from "../realtime/rooms/Room";
import { evaluateAchievements, type UnlockedAchievement } from "./achievement.service";

type BoundPlugin = GamePlugin & { ctx?: GameContext };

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
    return Number(room.settings.rounds);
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
      roundCounted: match.roundCounted,
      practice: match.practice,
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

  /** Sem oponente, só começa com `solo`: quem clicou já foi avisado de que vai treinar. */
  async start(io: Server, room: Room, solo = false): Promise<string> {
    if (room.phase !== "LOBBY" || room.starting) throw serviceError("MATCH_IN_PROGRESS", "A partida já começou.");
    const players = () => {
      const seats = room.connectedSeats();
      if (room.closed || seats.length === 0) throw serviceError("NOT_READY", "Não há ninguém conectado à mesa.");
      if (seats.length === 1 && !solo) throw serviceError("SOLO_CONFIRM", "Não há oponente na sala.");
      return seats;
    };
    let connected = players();
    const plugin = this.bindPlugin(io, room);
    let match;
    room.starting = true;
    try {
      match = await prisma.match.create({
        data: {
          roomCode: room.code,
          gameSlug: room.gameSlug,
          hostId: room.hostId,
          settingsJson: JSON.stringify(room.settings),
          players: { create: connected.map((seat) => ({ userId: seat.userId })) },
        },
      });
      // Enquanto o banco gravava, alguém pode ter saído ou a sala pode ter fechado.
      try {
        connected = players();
      } catch (error) {
        await prisma.match.update({ where: { id: match.id }, data: { status: "ABORTED", endedAt: new Date() } });
        throw error;
      }
    } catch (error) {
      // Avisos enviados durante a gravação diziam que não dava para iniciar.
      room.starting = false;
      if (!room.closed) this.emitLobby(io, room);
      throw error;
    }
    room.starting = false;
    const totals: Record<string, number> = {};
    const names: Record<string, string> = {};
    for (const seat of connected) {
      totals[seat.userId] = 0;
      names[seat.userId] = seat.displayName;
    }
    room.match = { matchId: match.id, roundIndex: 0, state: null, totals, names, practice: connected.length === 1, roundCounted: false, decided: false, kicked: new Set(), plugin };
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
    match.roundCounted = false;
    const seats = room.connectedSeats().map(toPublicSeat);
    for (const seat of seats) this.enroll(room, match, seat.userId);
    const ctx = this.contextOf(io, room, plugin);
    match.state = plugin.init(ctx, seats, room.settings, match.roundIndex, Date.now());
    room.version += 1;
    this.emitState(io, room, S2C.GAME_STARTED);
  }

  /** Põe a pessoa no placar da partida, com os pontos que já tinha. */
  private enroll(room: Room, match: MatchRuntime, userId: string): void {
    const seat = room.seats.get(userId);
    if (!seat) return;
    // Sentar com a rodada já contada não é jogá-la: o placar espera a próxima.
    if (match.totals[userId] === undefined && (!seat.connected || match.roundCounted)) return;
    match.totals[userId] ??= 0;
    match.names[userId] = seat.displayName;
    seat.score = match.totals[userId];
  }

  handleAction(
    io: Server,
    room: Room,
    userId: string,
    action: { type: string; [key: string]: unknown },
    ack?: (response: unknown) => void
  ): void {
    const match = room.match;
    if (!match || match.closing || room.phase !== "PLAYING") {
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
    if (!match || match.closing || !plugin || room.phase !== "PLAYING" || !plugin.onTimer) return;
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

  /** Devolve `false` se a rodada ou a fase que o anfitrião via já passou, ou se a partida está acabando. */
  forceEndRound(io: Server, room: Room, seen: RoundForceEndPayload): boolean {
    const match = room.match;
    const plugin = this.pluginOf(room);
    if (!match || match.closing || match.roundCounted || room.phase !== "PLAYING") return false;
    // Só o Stop tem fases.
    if (seen.roundIndex !== match.roundIndex || seen.phase !== (match.state as { phase?: string }).phase) return false;
    if (!plugin || !plugin.onTimer) {
      void this.endRound(io, room);
      return true;
    }
    let result;
    try {
      result = plugin.onTimer(match.state, "force", Date.now());
    } catch {
      void this.endRound(io, room);
      return true;
    }
    match.state = result.state;
    room.version += 1;
    this.emitState(io, room, S2C.GAME_STATE);
    if (result.roundOver) void this.endRound(io, room);
    return true;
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
    match.roundCounted = true;
    const isLast =
      match.roundIndex >= this.roundsOf(room) || (plugin ? plugin.isMatchOver(match.state) : true);
    match.decided = isLast;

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
    // A partida pode ter sido encerrada enquanto o banco gravava.
    if (room.match !== match || match.closing) return;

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

  endMatch(io: Server, room: Room, status: "FINISHED" | "ABORTED"): Promise<void> {
    const match = room.match;
    if (!match) return Promise.resolve();
    const finished = status === "FINISHED" || match.decided;
    match.closing ??= this.closeMatch(io, room, match, !finished ? "ABORTED" : match.practice ? "PRACTICE" : "FINISHED");
    return match.closing;
  }

  /** `PRACTICE` é o treino que foi até o fim: fica fora do ranking, do histórico e das medalhas. */
  private async closeMatch(
    io: Server,
    room: Room,
    match: MatchRuntime,
    status: "FINISHED" | "ABORTED" | "PRACTICE"
  ): Promise<void> {
    room.clearTimers();

    // Mesma pontuação, mesma colocação (1, 1, 3). Quem empata em primeiro vence junto; com todos em zero, ninguém vence.
    const standings: StandingRow[] = Object.keys(match.totals)
      .map((userId) => ({
        userId,
        name: room.seats.get(userId)?.displayName ?? match.names[userId] ?? "Jogador",
        score: match.totals[userId],
      }))
      .sort((a, b) => b.score - a.score)
      .map((row, _index, rows) => {
        const placement = rows.findIndex((other) => other.score === row.score) + 1;
        return { ...row, placement, isWinner: placement === 1 && row.score > 0 && status === "FINISHED" };
      });

    const matchId = match.matchId;
    const roundIndex = match.roundIndex;

    try {
      await prisma.$transaction(async (tx) => {
        await tx.match.update({
          where: { id: matchId },
          data: { status, endedAt: new Date(), roundsTotal: roundIndex },
        });
        // Quem desistiu antes de a partida começar não leva derrota.
        await tx.matchPlayer.deleteMany({ where: { matchId, userId: { notIn: standings.map((row) => row.userId) } } });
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

    let achievements: UnlockedAchievement[] = [];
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
      mvpUserId: standings.find((row) => row.isWinner)?.userId ?? null,
      achievements,
      practice: match.practice,
      aborted: status === "ABORTED",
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
    if (!match || match.closing || !plugin || room.phase !== "PLAYING" || !plugin.onPresence) return;
    const result = plugin.onPresence(match.state, Array.from(room.seats.values()).map(toPublicSeat), Date.now());
    match.state = result.state;
    room.version += 1;
    this.emitState(io, room, S2C.GAME_STATE);
    if (result.roundOver) void this.endRound(io, room);
  }

  onSeatRemoved(io: Server, room: Room): void {
    if (!room.match) return;
    // Quem está só recarregando a página ainda tem o lugar guardado, e a partida espera.
    if (room.seats.size === 0) {
      void this.endMatch(io, room, "ABORTED");
      return;
    }
    this.syncPresence(io, room);
  }

  /** Alguém sentou no meio da partida, ou voltou depois de cair. */
  onSeatAdded(io: Server, room: Room, userId: string): void {
    if (!room.match) return;
    this.enroll(room, room.match, userId);
    this.syncPresence(io, room);
  }
}

export const matchService = new MatchService();
export default matchService;