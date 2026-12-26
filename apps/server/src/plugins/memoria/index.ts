// apps/server/src/plugins/memoria/index.ts
import { GAME_META, normalizeSettings, type Difficulty, type PlayerSeat } from "@jogos/shared";
import type {
  ActionResult,
  GameAction,
  GameContext,
  GamePlugin,
  RoundResult,
} from "../../engine/GamePlugin";
import { armTurn, currentPlayer, nextTurn, startTurns, syncTurns, type TurnState } from "../../engine/turns";
import { pickFaces, shuffle } from "./faces";

export interface MemoriaState extends TurnState {
  game: "memoria";
  faces: string[];
  difficulty: Difficulty;
  found: boolean[];
  flipped: number[];
  pairsTotal: number;
  pairsFound: number;
  pairsBy: Record<string, number>;
  bonusBy: Record<string, number>;
  streakBy: Record<string, number>;
  bestStreak: Record<string, number>;
  roundIndex: number;
  finished: boolean;
}

/** Tempo com as duas cartas viradas. Os desenhos parecidos pedem mais tempo para comparar. */
function resolveMs(difficulty: Difficulty): number {
  return difficulty === "MUITO_FACIL" || difficulty === "FACIL" ? 900 : 1800;
}

function zeros(ids: string[]): Record<string, number> {
  const out: Record<string, number> = {};
  for (let i = 0; i < ids.length; i += 1) out[ids[i]] = 0;
  return out;
}

class MemoriaPlugin implements GamePlugin<MemoriaState> {
  slug = "memoria";
  maxPlayers = 6;
  defaultSettings: Record<string, unknown> = Object.assign({}, GAME_META.memoria.defaults);
  ctx?: GameContext;

  init(
    ctx: GameContext,
    seats: PlayerSeat[],
    settings: Record<string, unknown>,
    roundIndex: number,
    now: number
  ): MemoriaState {
    this.ctx = ctx;
    const rules = normalizeSettings("memoria", settings);
    const pairs = Number(rules.pairs);
    const difficulty = rules.difficulty as Difficulty;
    const faces = pickFaces(difficulty, pairs, ctx.rng.int);
    const deck = shuffle(faces.concat(faces), ctx.rng.int);
    const ids = seats.map((seat) => seat.userId);
    return {
      ...startTurns(ctx, seats, Number(rules.turnSeconds), now),
      game: "memoria",
      faces: deck,
      difficulty,
      found: deck.map(() => false),
      flipped: [],
      pairsTotal: pairs,
      pairsFound: 0,
      pairsBy: zeros(ids),
      bonusBy: zeros(ids),
      streakBy: zeros(ids),
      bestStreak: zeros(ids),
      roundIndex,
      finished: false,
    };
  }

  private finish(state: MemoriaState): void {
    state.finished = true;
    state.flipped = [];
    if (this.ctx) {
      this.ctx.clearTimer("turn");
      this.ctx.clearTimer("resolve");
    }
  }

  applyAction(
    state: MemoriaState,
    action: GameAction,
    byUserId: string,
    now: number
  ): ActionResult<MemoriaState> {
    if (state.finished) return { state, error: "ROUND_EXPIRED" };
    if (action.type !== "flipCard") return { state, error: "INVALID_ACTION" };
    if (state.turnOrder.length === 0) return { state, error: "INVALID_ACTION" };
    if (currentPlayer(state) !== byUserId) return { state, error: "NOT_YOUR_TURN" };
    if (now > state.deadlineAt) return { state, error: "ROUND_EXPIRED" };

    const cardId = Number(action.cardId);
    if (!Number.isInteger(cardId) || cardId < 0 || cardId >= state.faces.length) {
      return { state, error: "INVALID_ACTION" };
    }
    if (state.found[cardId]) return { state, error: "INVALID_ACTION" };
    if (state.flipped.includes(cardId)) return { state, error: "INVALID_ACTION" };
    if (state.flipped.length >= 2) return { state, error: "INVALID_ACTION" };

    state.flipped.push(cardId);
    if (state.flipped.length === 2 && this.ctx) {
      this.ctx.clearTimer("turn");
      this.ctx.setTimer(resolveMs(state.difficulty), "resolve");
    }
    return { state };
  }

  /** Confere as duas cartas viradas e as desvira. Devolve se eram um par. */
  private settle(state: MemoriaState, userId: string): boolean {
    const [first, second] = state.flipped;
    state.flipped = [];
    if (second === undefined || state.faces[first] !== state.faces[second]) {
      state.streakBy[userId] = 0;
      return false;
    }
    state.found[first] = true;
    state.found[second] = true;
    state.pairsFound += 1;
    state.pairsBy[userId] = (state.pairsBy[userId] ?? 0) + 1;
    state.streakBy[userId] = (state.streakBy[userId] ?? 0) + 1;
    if (state.streakBy[userId] >= 2) state.bonusBy[userId] = (state.bonusBy[userId] ?? 0) + 1;
    state.bestStreak[userId] = Math.max(state.bestStreak[userId] ?? 0, state.streakBy[userId]);
    return true;
  }

  onPresence(state: MemoriaState, seats: PlayerSeat[], now: number): ActionResult<MemoriaState> {
    if (state.finished) return { state };
    for (const { userId, connected } of seats) {
      if (!connected) continue;
      for (const counter of [state.pairsBy, state.bonusBy, state.streakBy, state.bestStreak]) counter[userId] ??= 0;
    }
    const current = currentPlayer(state);
    if (current && !seats.some((seat) => seat.userId === current)) {
      // Quem saiu leva o par que já tinha virado; as cartas não ficam abertas para o próximo.
      this.ctx?.clearTimer("resolve");
      this.settle(state, current);
      state.streakBy[current] = 0;
      if (state.pairsFound >= state.pairsTotal) {
        this.finish(state);
        return { state, roundOver: true };
      }
    }
    // Com duas cartas viradas, o prazo só volta a contar depois da conferência.
    const checking = state.flipped.length === 2;
    syncTurns(checking ? undefined : this.ctx, state, seats, now);
    return { state };
  }

  onTimer(state: MemoriaState, timerId: string, now: number): ActionResult<MemoriaState> {
    if (state.finished) return { state };

    if (timerId === "force") {
      // O par virado conta, mesmo que a conferência não tenha terminado.
      if (state.flipped.length === 2) this.settle(state, currentPlayer(state));
      this.finish(state);
      return { state, roundOver: true };
    }

    if (state.turnOrder.length === 0) {
      this.finish(state);
      return { state, roundOver: true };
    }

    const userId = currentPlayer(state);

    if (timerId === "resolve") {
      if (state.flipped.length !== 2) return { state };
      if (!this.settle(state, userId)) {
        nextTurn(this.ctx, state, now);
        return { state };
      }
      if (state.pairsFound >= state.pairsTotal) {
        this.finish(state);
        return { state, roundOver: true };
      }
      armTurn(this.ctx, state, now);
      return { state };
    }

    if (timerId === "turn") {
      state.flipped = [];
      state.streakBy[userId] = 0;
      nextTurn(this.ctx, state, now);
      return { state };
    }

    return { state };
  }

  publicState(state: MemoriaState, _forUserId: string): unknown {
    const cards = state.faces.map((face, id) => ({
      id,
      found: state.found[id],
      face: state.found[id] || state.flipped.includes(id) ? face : null,
    }));
    return {
      game: "memoria",
      cards,
      difficulty: state.difficulty,
      flipped: state.flipped.slice(),
      turnUserId: currentPlayer(state),
      deadlineAt: state.deadlineAt,
      turnSeconds: state.turnSeconds,
      pairsFound: state.pairsFound,
      pairsTotal: state.pairsTotal,
      pairsBy: Object.assign({}, state.pairsBy),
      bonusBy: Object.assign({}, state.bonusBy),
      roundIndex: state.roundIndex,
      finished: state.finished,
    };
  }

  roundResult(state: MemoriaState): RoundResult | null {
    if (!state.finished) return null;
    const points: Record<string, number> = {};
    // Quem saiu no meio mantém os pares que já tinha feito.
    for (const [userId, pairs] of Object.entries(state.pairsBy)) {
      points[userId] = pairs * 10 + (state.bonusBy[userId] ?? 0) * 5;
    }
    return {
      points,
      detail: {
        pairsBy: Object.assign({}, state.pairsBy),
        bonusBy: Object.assign({}, state.bonusBy),
        bestStreak: Object.assign({}, state.bestStreak),
      },
      summary: {
        bestStreak: Object.assign({}, state.bestStreak),
        pairsBy: Object.assign({}, state.pairsBy),
      },
    };
  }

  isMatchOver(state: MemoriaState): boolean {
    return state.finished;
  }
}

export const memoria = new MemoriaPlugin();
export default memoria;