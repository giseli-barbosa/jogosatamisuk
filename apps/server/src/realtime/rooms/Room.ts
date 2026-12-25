// apps/server/src/realtime/rooms/Room.ts
import {
  GAME_META,
  type GameSlug,
  type LobbyUpdatedPayload,
  type PlayerSeat,
  type RoomPhase,
  type RoomSettings,
  type RoomSnapshot,
  type RoomThemeId,
  type Spectator,
} from "@jogos/shared";

export interface Seat extends PlayerSeat {
  socketId: string | null;
  seatHeldUntil?: number;
}

export interface SpectatorEntry extends Spectator {
  socketId: string | null;
  connected: boolean;
}

export interface MatchRuntime {
  matchId: string;
  roundIndex: number;
  state: unknown;
  totals: Record<string, number>;
  plugin?: unknown;
}

export interface RoomUser {
  id: string;
  displayName: string;
  avatarId: string;
}

function clamp(value: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, value));
}

function toNumber(value: unknown, fallback: number): number {
  const parsed = Number(value);
  return Number.isFinite(parsed) ? parsed : fallback;
}

function normalizeSettings(raw: Record<string, unknown>, seatsMaxFallback: number): RoomSettings {
  const merged = Object.assign({}, raw) as RoomSettings;
  merged.allowSpectators = typeof raw.allowSpectators === "boolean" ? raw.allowSpectators : true;
  merged.seatsMax = clamp(toNumber(raw.seatsMax, seatsMaxFallback), 2, 8);
  return merged;
}

function publicSeat(seat: Seat): PlayerSeat {
  return {
    userId: seat.userId,
    displayName: seat.displayName,
    avatarId: seat.avatarId,
    ready: seat.ready,
    connected: seat.connected,
    score: seat.score,
  };
}

function publicSpectator(entry: SpectatorEntry): Spectator {
  return {
    userId: entry.userId,
    displayName: entry.displayName,
    avatarId: entry.avatarId,
  };
}

export class Room {
  phase: RoomPhase = "LOBBY";
  version = 0;
  seats = new Map<string, Seat>();
  spectators = new Map<string, SpectatorEntry>();
  readonly createdAt = Date.now();
  lastEmptyAt = Date.now();
  themeId: RoomThemeId;
  settings: RoomSettings;
  match: MatchRuntime | null = null;
  timers = new Map<string, NodeJS.Timeout>();
  /** Palavras que já saíram na sala. Vive na memória, como a própria sala. */
  readonly used = new Set<string>();

  constructor(
    public readonly code: string,
    public readonly gameSlug: GameSlug,
    public hostId: string,
    public maxPlayers: number,
    settings: Record<string, unknown>,
    themeId?: RoomThemeId
  ) {
    this.settings = normalizeSettings(settings, maxPlayers);
    this.maxPlayers = this.settings.seatsMax;
    this.themeId = themeId ?? "feltro";
  }

  get ioRoom(): string {
    return "room:" + this.code;
  }

  get seatsMax(): number {
    return this.settings.seatsMax;
  }

  get allowSpectators(): boolean {
    return this.settings.allowSpectators;
  }

  get participantCount(): number {
    return this.seats.size + this.spectators.size;
  }

  isEmpty(): boolean {
    return this.seats.size === 0 && this.spectators.size === 0;
  }

  isSeated(userId: string): boolean {
    return this.seats.has(userId);
  }

  isSpectator(userId: string): boolean {
    return this.spectators.has(userId);
  }

  hasParticipant(userId: string): boolean {
    return this.seats.has(userId) || this.spectators.has(userId);
  }

  getSocketId(userId: string): string | null {
    const seat = this.seats.get(userId);
    if (seat) return seat.socketId;
    const spectator = this.spectators.get(userId);
    if (spectator) return spectator.socketId;
    return null;
  }

  private touchOccupancy(): void {
    this.lastEmptyAt = this.isEmpty() ? Date.now() : 0;
  }

  addSeat(user: RoomUser, socketId: string): Seat | null {
    const existing = this.seats.get(user.id);
    if (existing) {
      existing.socketId = socketId;
      existing.connected = true;
      existing.seatHeldUntil = undefined;
      existing.displayName = user.displayName;
      existing.avatarId = user.avatarId;
      this.spectators.delete(user.id);
      this.touchOccupancy();
      return existing;
    }
    if (this.seats.size >= this.seatsMax) return null;
    const seat: Seat = {
      userId: user.id,
      displayName: user.displayName,
      avatarId: user.avatarId,
      ready: false,
      connected: true,
      score: 0,
      socketId,
    };
    this.seats.set(user.id, seat);
    this.spectators.delete(user.id);
    this.touchOccupancy();
    return seat;
  }

  addSpectator(user: RoomUser, socketId: string): SpectatorEntry | null {
    if (this.seats.has(user.id)) return null;
    const existing = this.spectators.get(user.id);
    if (existing) {
      existing.socketId = socketId;
      existing.connected = true;
      existing.displayName = user.displayName;
      existing.avatarId = user.avatarId;
      this.touchOccupancy();
      return existing;
    }
    const entry: SpectatorEntry = {
      userId: user.id,
      displayName: user.displayName,
      avatarId: user.avatarId,
      socketId,
      connected: true,
    };
    this.spectators.set(user.id, entry);
    this.touchOccupancy();
    return entry;
  }

  watch(userId: string): boolean {
    const seat = this.seats.get(userId);
    if (!seat) return false;
    if (!this.allowSpectators) return false;
    this.seats.delete(userId);
    this.spectators.set(userId, {
      userId: seat.userId,
      displayName: seat.displayName,
      avatarId: seat.avatarId,
      socketId: seat.socketId,
      connected: seat.connected,
    });
    if (this.hostId === userId) this.transferHost();
    this.touchOccupancy();
    return true;
  }

  sit(userId: string): Seat | null {
    const entry = this.spectators.get(userId);
    if (!entry) return null;
    if (this.seats.size >= this.seatsMax) return null;
    this.spectators.delete(userId);
    const seat: Seat = {
      userId: entry.userId,
      displayName: entry.displayName,
      avatarId: entry.avatarId,
      ready: false,
      connected: entry.connected,
      score: this.match ? this.match.totals[userId] ?? 0 : 0,
      socketId: entry.socketId,
    };
    this.seats.set(userId, seat);
    this.touchOccupancy();
    return seat;
  }

  removeSeat(userId: string): void {
    this.seats.delete(userId);
    if (this.hostId === userId) this.transferHost();
    this.touchOccupancy();
  }

  removeSpectator(userId: string): void {
    this.spectators.delete(userId);
    if (this.hostId === userId) this.transferHost();
    this.touchOccupancy();
  }

  removeParticipant(userId: string): void {
    this.seats.delete(userId);
    this.spectators.delete(userId);
    if (this.hostId === userId) this.transferHost();
    this.touchOccupancy();
  }

  transferHost(): string | null {
    const seats = Array.from(this.seats.values());
    const spectators = Array.from(this.spectators.values());
    const next =
      seats.find((seat) => seat.connected) ??
      seats[0] ??
      spectators.find((entry) => entry.connected) ??
      spectators[0] ??
      null;
    if (next) {
      this.hostId = next.userId;
      return next.userId;
    }
    return null;
  }

  setTheme(themeId: RoomThemeId): void {
    this.themeId = themeId;
  }

  setSettings(partial: Record<string, unknown>): boolean {
    if (partial.seatsMax !== undefined) {
      const requested = clamp(toNumber(partial.seatsMax, this.seatsMax), 2, 8);
      if (requested < this.seats.size) return false;
    }
    const merged = normalizeSettings(Object.assign({}, this.settings, partial), this.seatsMax);
    this.settings = merged;
    this.maxPlayers = merged.seatsMax;
    if (!merged.allowSpectators && this.spectators.size > 0) {
      const ids = Array.from(this.spectators.keys());
      for (let i = 0; i < ids.length; i += 1) {
        this.removeSpectator(ids[i]);
      }
    }
    return true;
  }

  clearSpectators(): string[] {
    const entries = Array.from(this.spectators.values());
    const removed: string[] = [];
    for (let i = 0; i < entries.length; i += 1) {
      removed.push(entries[i].userId);
      this.removeSpectator(entries[i].userId);
    }
    return removed;
  }

  canStart(): boolean {
    const meta = GAME_META[this.gameSlug];
    const connected = Array.from(this.seats.values()).filter((seat) => seat.connected);
    return (
      this.phase === "LOBBY" &&
      connected.length >= meta.minPlayers &&
      connected.every((seat) => seat.ready)
    );
  }

  connectedSeats(): Seat[] {
    return Array.from(this.seats.values()).filter((seat) => seat.connected);
  }

  clearTimers(): void {
    const values = Array.from(this.timers.values());
    for (let i = 0; i < values.length; i += 1) {
      clearTimeout(values[i]);
    }
    this.timers.clear();
  }

  snapshot(): RoomSnapshot {
    return {
      code: this.code,
      gameSlug: this.gameSlug,
      phase: this.phase,
      hostId: this.hostId,
      maxPlayers: this.maxPlayers,
      themeId: this.themeId,
      settings: Object.assign({}, this.settings),
      players: Array.from(this.seats.values()).map(publicSeat),
      spectators: Array.from(this.spectators.values()).map(publicSpectator),
      match: null,
    };
  }

  lobbyPayload(): LobbyUpdatedPayload {
    return {
      code: this.code,
      gameSlug: this.gameSlug,
      phase: this.phase,
      hostId: this.hostId,
      maxPlayers: this.maxPlayers,
      themeId: this.themeId,
      settings: Object.assign({}, this.settings),
      players: Array.from(this.seats.values()).map(publicSeat),
      spectators: Array.from(this.spectators.values()).map(publicSpectator),
      canStart: this.canStart(),
    };
  }
}