// Fila da vez, usada pelos jogos em que joga um de cada vez.
import type { PlayerSeat } from "@jogos/shared";
import type { GameContext } from "./GamePlugin";

export interface TurnState {
  turnOrder: string[];
  turnIdx: number;
  turnSeconds: number;
  deadlineAt: number;
  /** Quem está conectado agora. */
  online: string[];
  /** Prazo original da jogada, guardado enquanto quem joga está desconectado. */
  heldDeadlineAt: number | null;
}

/** Quanto a mesa espera por quem caiu na própria vez. Dá tempo de recarregar a página. */
export const AWAY_MS = 10_000;

export function startTurns(ctx: GameContext, seats: PlayerSeat[], turnSeconds: number, now: number, first = 0): TurnState {
  const order = seats.map((seat) => seat.userId);
  const turns: TurnState = {
    turnOrder: order.slice(first).concat(order.slice(0, first)),
    turnIdx: 0,
    turnSeconds,
    deadlineAt: 0,
    online: seats.filter((seat) => seat.connected).map((seat) => seat.userId),
    heldDeadlineAt: null,
  };
  armTurn(ctx, turns, now);
  return turns;
}

export function currentPlayer(state: TurnState): string {
  return state.turnOrder[state.turnIdx] ?? "";
}

export function isAway(state: TurnState, userId: string): boolean {
  return !state.online.includes(userId);
}

function setDeadline(ctx: GameContext | undefined, state: TurnState, deadlineAt: number, now: number): void {
  const away = isAway(state, currentPlayer(state)) && deadlineAt - now > AWAY_MS;
  state.heldDeadlineAt = away ? deadlineAt : null;
  state.deadlineAt = away ? now + AWAY_MS : deadlineAt;
  ctx?.setTimer(state.deadlineAt - now, "turn");
}

/** Dá o tempo inteiro da jogada a quem está na vez. */
export function armTurn(ctx: GameContext | undefined, state: TurnState, now: number): void {
  setDeadline(ctx, state, now + state.turnSeconds * 1000, now);
}

function skipAway(state: TurnState): void {
  const size = state.turnOrder.length;
  for (let step = 0; step < size; step += 1) {
    const index = (state.turnIdx + step) % size;
    if (isAway(state, state.turnOrder[index])) continue;
    state.turnIdx = index;
    return;
  }
}

/** Passa a vez, pulando quem está desconectado. */
export function nextTurn(ctx: GameContext | undefined, state: TurnState, now: number): void {
  if (state.turnOrder.length === 0) return;
  state.turnIdx = (state.turnIdx + 1) % state.turnOrder.length;
  skipAway(state);
  armTurn(ctx, state, now);
}

/** Acerta a fila com quem está na mesa: entra no fim quem sentou, sai quem saiu. */
export function syncTurns(ctx: GameContext | undefined, state: TurnState, seats: PlayerSeat[], now: number): void {
  const before = currentPlayer(state);
  // Quem está fora desde antes da rodada só entra na fila quando aparecer.
  const seated = seats.filter((seat) => seat.connected || state.turnOrder.includes(seat.userId)).map((seat) => seat.userId);
  state.online = seats.filter((seat) => seat.connected).map((seat) => seat.userId);

  const removedBefore = state.turnOrder.slice(0, state.turnIdx).filter((id) => !seated.includes(id)).length;
  const kept = state.turnOrder.filter((id) => seated.includes(id));
  // Quem senta agora joga por último nesta volta: entra antes de quem está na vez.
  const position = state.turnIdx - removedBefore;
  const added = seated.filter((id) => !state.turnOrder.includes(id));
  state.turnOrder = kept.slice(0, position).concat(added, kept.slice(position));
  state.turnIdx = state.turnOrder.length === 0 ? 0 : (position + (position < kept.length ? added.length : 0)) % state.turnOrder.length;

  if (currentPlayer(state) !== before) {
    skipAway(state);
    armTurn(ctx, state, now);
  } else if (isAway(state, before) ? state.heldDeadlineAt === null : state.heldDeadlineAt !== null) {
    setDeadline(ctx, state, state.heldDeadlineAt ?? state.deadlineAt, now);
  }
}
