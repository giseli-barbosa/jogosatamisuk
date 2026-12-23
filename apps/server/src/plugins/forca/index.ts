// apps/server/src/plugins/forca/index.ts
import { GAME_META, type PlayerSeat } from "@jogos/shared";
import type {
  ActionResult,
  GameAction,
  GameContext,
  GamePlugin,
  RoundResult,
} from "../../engine/GamePlugin";
import { normalizeDifficulty, wordsFor } from "./words";

export interface ForcaState {
  game: "forca";
  word: string;
  revealed: boolean[];
  guessed: string[];
  errors: number;
  maxErrors: number;
  turnOrder: string[];
  turnIdx: number;
  turnSeconds: number;
  deadlineAt: number;
  roundIndex: number;
  rounds: number;
  finished: boolean;
  solverId: string | null;
  correctBy: Record<string, number>;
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

function normalizeLetter(value: unknown): string {
  return String(value ?? "")
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toUpperCase()
    .slice(0, 1);
}

class ForcaPlugin implements GamePlugin<ForcaState> {
  slug = "forca";
  minPlayers = 2;
  maxPlayers = 8;
  defaultSettings: Record<string, unknown> = Object.assign({}, GAME_META.forca.defaults);
  ctx?: GameContext;

  init(
    ctx: GameContext,
    seats: PlayerSeat[],
    settings: Record<string, unknown>,
    roundIndex: number,
    now: number
  ): ForcaState {
    this.ctx = ctx;
    const difficulty = normalizeDifficulty(settings.difficulty);
    const pool = wordsFor(difficulty);
    const word = pool[ctx.rng.int(pool.length)];
    const order = seats.map((seat) => seat.userId);
    const rotation = order.length > 0 ? (roundIndex - 1) % order.length : 0;
    const turnOrder = order.slice(rotation).concat(order.slice(0, rotation));
    const turnSeconds = clamp(Math.floor(toNumber(settings.turnSeconds, 45)), 10, 60);
    const maxErrors = clamp(Math.floor(toNumber(settings.maxErrors, 6)), 4, 10);
    const rounds = clamp(Math.floor(toNumber(settings.rounds, 3)), 1, 10);

    const state: ForcaState = {
      game: "forca",
      word,
      revealed: word.split("").map(() => false),
      guessed: [],
      errors: 0,
      maxErrors,
      turnOrder,
      turnIdx: 0,
      turnSeconds,
      deadlineAt: now + turnSeconds * 1000,
      roundIndex,
      rounds,
      finished: false,
      solverId: null,
      correctBy: zeros(order),
    };
    ctx.setTimer(turnSeconds * 1000, "turn");
    return state;
  }

  private armTurn(state: ForcaState, now: number): void {
    state.deadlineAt = now + state.turnSeconds * 1000;
    if (this.ctx) this.ctx.setTimer(state.turnSeconds * 1000, "turn");
  }

  private finish(state: ForcaState): void {
    state.finished = true;
    if (this.ctx) this.ctx.clearTimer("turn");
  }

  applyAction(
    state: ForcaState,
    action: GameAction,
    byUserId: string,
    now: number
  ): ActionResult<ForcaState> {
    if (state.finished) return { state, error: "ROUND_EXPIRED" };
    if (action.type !== "guessLetter") return { state, error: "INVALID_ACTION" };
    if (state.turnOrder.length === 0) return { state, error: "INVALID_ACTION" };
    if (state.turnOrder[state.turnIdx] !== byUserId) return { state, error: "NOT_YOUR_TURN" };
    if (now > state.deadlineAt) return { state, error: "ROUND_EXPIRED" };

    const letter = normalizeLetter(action.letter);
    if (!/^[A-Z]$/.test(letter)) return { state, error: "INVALID_ACTION" };
    if (state.guessed.includes(letter)) return { state, error: "INVALID_ACTION" };

    state.guessed.push(letter);
    let hit = false;
    const letters = state.word.split("");
    for (let i = 0; i < letters.length; i += 1) {
      if (letters[i] === letter) {
        state.revealed[i] = true;
        hit = true;
      }
    }

    if (hit) {
      state.correctBy[byUserId] = (state.correctBy[byUserId] ?? 0) + 1;
      if (state.revealed.every(Boolean)) state.solverId = byUserId;
      this.armTurn(state, now);
    } else {
      state.errors += 1;
      state.turnIdx = (state.turnIdx + 1) % state.turnOrder.length;
      this.armTurn(state, now);
    }

    const solved = state.revealed.every(Boolean);
    const hanged = state.errors >= state.maxErrors;
    if (solved || hanged) {
      this.finish(state);
      return { state, roundOver: true };
    }
    return { state };
  }

  onTimer(state: ForcaState, timerId: string, now: number): ActionResult<ForcaState> {
    if (state.finished) return { state };
    if (timerId === "force") {
      this.finish(state);
      return { state, roundOver: true };
    }
    if (state.turnOrder.length === 0) {
      this.finish(state);
      return { state, roundOver: true };
    }
    state.errors += 1;
    state.turnIdx = (state.turnIdx + 1) % state.turnOrder.length;
    if (state.errors >= state.maxErrors) {
      this.finish(state);
      return { state, roundOver: true };
    }
    this.armTurn(state, now);
    return { state };
  }

  publicState(state: ForcaState, _forUserId: string): unknown {
    const letters = state.word.split("");
    const masked = letters.map((letter, index) => (state.revealed[index] ? letter : "_")).join(" ");
    return {
      game: "forca",
      masked,
      guessed: state.guessed.slice(),
      errors: state.errors,
      maxErrors: state.maxErrors,
      turnUserId: state.turnOrder[state.turnIdx] ?? "",
      deadlineAt: state.deadlineAt,
      turnSeconds: state.turnSeconds,
      roundIndex: state.roundIndex,
      rounds: state.rounds,
      finished: state.finished,
      correctBy: Object.assign({}, state.correctBy),
    };
  }

  roundResult(state: ForcaState): RoundResult | null {
    if (!state.finished) return null;
    const points: Record<string, number> = {};
    for (let i = 0; i < state.turnOrder.length; i += 1) {
      const userId = state.turnOrder[i];
      points[userId] = (state.correctBy[userId] ?? 0) * 10;
    }
    const perfect = state.solverId !== null && state.errors === 0;
    if (state.solverId) {
      points[state.solverId] = (points[state.solverId] ?? 0) + 50 + (perfect ? 30 : 0);
    }
    return {
      points,
      detail: {
        perfect,
        errors: state.errors,
        solverId: state.solverId,
        correctBy: Object.assign({}, state.correctBy),
      },
      summary: {
        word: state.word,
        errors: state.errors,
        solverId: state.solverId,
        perfect,
      },
    };
  }

  isMatchOver(_state: ForcaState): boolean {
    return false;
  }
}

export const forca = new ForcaPlugin();
export default forca;