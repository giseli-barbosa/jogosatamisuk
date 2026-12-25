// apps/server/src/plugins/memoria/index.ts
import { GAME_META, normalizeDifficulty, type Difficulty, type PlayerSeat } from "@jogos/shared";
import type {
  ActionResult,
  GameAction,
  GameContext,
  GamePlugin,
  RoundResult,
} from "../../engine/GamePlugin";
import { pickFaces, shuffle } from "./faces";

export interface MemoriaState {
  game: "memoria";
  faces: string[];
  difficulty: Difficulty;
  found: boolean[];
  flipped: number[];
  turnOrder: string[];
  turnIdx: number;
  pairsTotal: number;
  pairsFound: number;
  pairsBy: Record<string, number>;
  bonusBy: Record<string, number>;
  streakBy: Record<string, number>;
  bestStreak: Record<string, number>;
  turnSeconds: number;
  deadlineAt: number;
  roundIndex: number;
  finished: boolean;
}

/** Tempo com as duas cartas viradas. Os desenhos parecidos pedem mais tempo para comparar. */
function resolveMs(difficulty: Difficulty): number {
  return difficulty === "MUITO_FACIL" || difficulty === "FACIL" ? 900 : 1800;
}

function clamp(value: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, value));
}

function toNumber(value: unknown, fallback: number): number {
  const parsed = Number(value);
  return Number.isFinite(parsed) ? parsed : fallback;
}

function zeros(ids: string[]): Record<string, number> {
  const out: Record<string, number> = {};
  for (let i = 0; i < ids.length; i += 1) out[ids[i]] = 0;
  return out;
}

class MemoriaPlugin implements GamePlugin<MemoriaState> {
  slug = "memoria";
  minPlayers = 1;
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
    const pairs = clamp(Math.floor(toNumber(settings.pairs, 12)), 6, 24);
    const difficulty = normalizeDifficulty(settings.difficulty, "FACIL");
    const faces = pickFaces(difficulty, pairs, ctx.rng.int);
    const deck = shuffle(faces.concat(faces), ctx.rng.int);
    const turnOrder = seats.map((seat) => seat.userId);
    const turnSeconds = clamp(Math.floor(toNumber(settings.turnSeconds, 30)), 10, 60);
    const state: MemoriaState = {
      game: "memoria",
      faces: deck,
      difficulty,
      found: deck.map(() => false),
      flipped: [],
      turnOrder,
      turnIdx: 0,
      pairsTotal: pairs,
      pairsFound: 0,
      pairsBy: zeros(turnOrder),
      bonusBy: zeros(turnOrder),
      streakBy: zeros(turnOrder),
      bestStreak: zeros(turnOrder),
      turnSeconds,
      deadlineAt: now + turnSeconds * 1000,
      roundIndex,
      finished: false,
    };
    ctx.setTimer(turnSeconds * 1000, "turn");
    return state;
  }

  private armTurn(state: MemoriaState, now: number): void {
    state.deadlineAt = now + state.turnSeconds * 1000;
    if (this.ctx) this.ctx.setTimer(state.turnSeconds * 1000, "turn");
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
    if (state.turnOrder[state.turnIdx] !== byUserId) return { state, error: "NOT_YOUR_TURN" };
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

  onTimer(state: MemoriaState, timerId: string, now: number): ActionResult<MemoriaState> {
    if (state.finished) return { state };

    if (timerId === "force") {
      this.finish(state);
      return { state, roundOver: true };
    }

    if (state.turnOrder.length === 0) {
      this.finish(state);
      return { state, roundOver: true };
    }

    const userId = state.turnOrder[state.turnIdx];

    if (timerId === "resolve") {
      if (state.flipped.length !== 2) return { state };
      const first = state.flipped[0];
      const second = state.flipped[1];
      if (state.faces[first] === state.faces[second]) {
        state.found[first] = true;
        state.found[second] = true;
        state.pairsFound += 1;
        state.pairsBy[userId] = (state.pairsBy[userId] ?? 0) + 1;
        state.streakBy[userId] = (state.streakBy[userId] ?? 0) + 1;
        if (state.streakBy[userId] >= 2) {
          state.bonusBy[userId] = (state.bonusBy[userId] ?? 0) + 1;
        }
        state.bestStreak[userId] = Math.max(
          state.bestStreak[userId] ?? 0,
          state.streakBy[userId]
        );
        state.flipped = [];
        if (state.pairsFound >= state.pairsTotal) {
          this.finish(state);
          return { state, roundOver: true };
        }
        this.armTurn(state, now);
        return { state };
      }
      state.streakBy[userId] = 0;
      state.flipped = [];
      state.turnIdx = (state.turnIdx + 1) % state.turnOrder.length;
      this.armTurn(state, now);
      return { state };
    }

    if (timerId === "turn") {
      state.flipped = [];
      state.streakBy[userId] = 0;
      state.turnIdx = (state.turnIdx + 1) % state.turnOrder.length;
      this.armTurn(state, now);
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
      turnUserId: state.turnOrder[state.turnIdx] ?? "",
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
    for (let i = 0; i < state.turnOrder.length; i += 1) {
      const userId = state.turnOrder[i];
      points[userId] = (state.pairsBy[userId] ?? 0) * 10 + (state.bonusBy[userId] ?? 0) * 5;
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