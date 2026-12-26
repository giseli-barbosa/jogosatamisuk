// apps/server/src/plugins/forca/index.ts
import { GAME_META, normalizeDifficulty, type Difficulty, type PlayerSeat } from "@jogos/shared";
import type {
  ActionResult,
  GameAction,
  GameContext,
  GamePlugin,
  RoundResult,
} from "../../engine/GamePlugin";
import { plainLetters, WORDS, type ForcaWord } from "./words";

/** A última jogada, para todos entenderem o que acabou de acontecer. */
export interface ForcaMove {
  userId: string;
  kind: "hit" | "miss" | "word" | "wrongWord" | "timeout";
  letter?: string;
  count?: number;
  word?: string;
}

export interface ForcaState {
  game: "forca";
  /** Letras do jogo, sem acento. */
  word: string;
  /** A palavra como se escreve. Tem o mesmo número de letras de `word`. */
  display: string;
  theme: string;
  hint: string;
  difficulty: Difficulty;
  lastMove: ForcaMove | null;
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

/** Com quantos erros a explicação aparece para todos: metade do limite. */
function hintAt(state: ForcaState): number {
  return Math.ceil(state.maxErrors / 2);
}

function hintOpen(state: ForcaState): boolean {
  return state.errors >= hintAt(state);
}

/** O que ganha a mais quem resolve: 50, ou 25 com a dica aberta, e outros 30 se ninguém errou. */
function solveBonus(state: ForcaState): number {
  if (!state.solverId) return 0;
  return (hintOpen(state) ? 25 : 50) + (state.errors === 0 ? 30 : 0);
}

/** Sorteia uma palavra que ainda não saiu na sala. Quando o nível se esgota, ele recomeça. */
function pickWord(ctx: GameContext, difficulty: Difficulty): ForcaWord {
  const used = ctx.used ?? new Set<string>();
  const all = WORDS[difficulty];
  let pool = all.filter((entry) => !used.has(entry.word));
  if (pool.length === 0) {
    for (const entry of all) used.delete(entry.word);
    pool = all;
  }
  const picked = pool[ctx.rng.int(pool.length)];
  used.add(picked.word);
  return picked;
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
    const difficulty = normalizeDifficulty(settings.difficulty, "MEDIA");
    const picked = pickWord(ctx, difficulty);
    const word = plainLetters(picked.word);
    const order = seats.map((seat) => seat.userId);
    const rotation = order.length > 0 ? (roundIndex - 1) % order.length : 0;
    const turnOrder = order.slice(rotation).concat(order.slice(0, rotation));
    const turnSeconds = clamp(Math.floor(toNumber(settings.turnSeconds, 45)), 10, 60);
    const maxErrors = clamp(Math.floor(toNumber(settings.maxErrors, 6)), 4, 10);
    const rounds = clamp(Math.floor(toNumber(settings.rounds, 3)), 1, 10);

    const state: ForcaState = {
      game: "forca",
      word,
      display: picked.word.toUpperCase(),
      theme: picked.theme,
      hint: picked.hint,
      difficulty,
      lastMove: null,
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
    if (action.type !== "guessLetter" && action.type !== "guessWord") return { state, error: "INVALID_ACTION" };
    if (state.turnOrder.length === 0) return { state, error: "INVALID_ACTION" };
    if (state.turnOrder[state.turnIdx] !== byUserId) return { state, error: "NOT_YOUR_TURN" };
    if (now > state.deadlineAt) return { state, error: "ROUND_EXPIRED" };

    if (action.type === "guessWord") return this.guessWord(state, plainLetters(action.word), byUserId, now);

    const letter = plainLetters(action.letter).slice(0, 1);
    if (!/^[A-Z]$/.test(letter)) return { state, error: "INVALID_ACTION" };
    if (state.guessed.includes(letter)) return { state, error: "INVALID_ACTION" };

    state.guessed.push(letter);
    let count = 0;
    const letters = state.word.split("");
    for (let i = 0; i < letters.length; i += 1) {
      if (letters[i] === letter) {
        state.revealed[i] = true;
        count += 1;
      }
    }

    if (count === 0) return this.miss(state, { userId: byUserId, kind: "miss", letter }, now);

    state.lastMove = { userId: byUserId, kind: "hit", letter, count };
    state.correctBy[byUserId] = (state.correctBy[byUserId] ?? 0) + 1;
    if (state.revealed.every(Boolean)) return this.solve(state, byUserId);
    this.armTurn(state, now);
    return { state };
  }

  private guessWord(state: ForcaState, word: string, byUserId: string, now: number): ActionResult<ForcaState> {
    if (word.length !== state.word.length) return { state, error: "WRONG_LENGTH" };
    if (word !== state.word) return this.miss(state, { userId: byUserId, kind: "wrongWord", word }, now);

    const hidden = new Set(state.word.split("").filter((_letter, index) => !state.revealed[index]));
    state.correctBy[byUserId] = (state.correctBy[byUserId] ?? 0) + hidden.size;
    state.revealed = state.revealed.map(() => true);
    state.lastMove = { userId: byUserId, kind: "word" };
    return this.solve(state, byUserId);
  }

  private solve(state: ForcaState, byUserId: string): ActionResult<ForcaState> {
    state.solverId = byUserId;
    this.finish(state);
    return { state, roundOver: true };
  }

  /** Conta um erro e passa a vez. */
  private miss(state: ForcaState, move: ForcaMove, now: number): ActionResult<ForcaState> {
    state.lastMove = move;
    state.errors += 1;
    state.turnIdx = (state.turnIdx + 1) % state.turnOrder.length;
    if (state.errors >= state.maxErrors) {
      this.finish(state);
      return { state, roundOver: true };
    }
    this.armTurn(state, now);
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
    return this.miss(state, { userId: state.turnOrder[state.turnIdx], kind: "timeout" }, now);
  }

  publicState(state: ForcaState, _forUserId: string): unknown {
    const letters = Array.from(state.display);
    const masked = letters.map((letter, index) => (state.revealed[index] ? letter : "_")).join(" ");
    return {
      game: "forca",
      masked,
      theme: state.theme,
      difficulty: state.difficulty,
      hint: state.finished || hintOpen(state) ? state.hint : null,
      hintAt: hintAt(state),
      word: state.finished ? state.display : null,
      solverId: state.finished ? state.solverId : null,
      bonus: state.finished ? solveBonus(state) : 0,
      lastMove: state.lastMove,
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
      points[state.solverId] = (points[state.solverId] ?? 0) + solveBonus(state);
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
        word: state.display,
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