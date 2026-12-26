// apps/server/src/engine/GamePlugin.ts
import type { PlayerSeat } from "@jogos/shared";

export interface GameContext {
  rng: { int(maxExclusive: number): number };
  setTimer(ms: number, id: string): void;
  clearTimer(id: string): void;
  /** O que já saiu nesta sala, para não repetir na partida seguinte. */
  used?: Set<string>;
  log?(message: string): void;
}

export interface GameAction {
  type: string;
  [key: string]: unknown;
}

export interface ActionResult<S> {
  state: S;
  roundOver?: boolean;
  error?: string;
}

export interface RoundResult {
  points: Record<string, number>;
  detail?: Record<string, unknown>;
  summary?: Record<string, unknown>;
}

export interface GamePlugin<S = unknown> {
  slug: string;
  maxPlayers: number;
  defaultSettings: Record<string, unknown>;
  ctx?: GameContext;

  init(
    ctx: GameContext,
    seats: PlayerSeat[],
    settings: Record<string, unknown>,
    roundIndex: number,
    now: number
  ): S;

  applyAction(state: S, action: GameAction, byUserId: string, now: number): ActionResult<S>;

  onTimer?(state: S, timerId: string, now: number): ActionResult<S>;

  /**
   * Alguém sentou, saiu, caiu ou voltou. `seats` traz quem está na mesa agora, inclusive quem está
   * sem conexão: só entra no placar da rodada quem aparecer conectado.
   */
  onPresence?(state: S, seats: PlayerSeat[], now: number): ActionResult<S>;

  publicState(state: S, forUserId: string): unknown;

  roundResult(state: S): RoundResult | null;

  isMatchOver(state: S): boolean;
}