// apps/server/src/plugins/forca/index.ts
import { GAME_META, normalizeSettings, type Difficulty, type PlayerSeat } from "@jogos/shared";
import type {
  ActionResult,
  GameAction,
  GameContext,
  GamePlugin,
  RoundResult,
} from "../../engine/GamePlugin";
import { armTurn, currentPlayer, isAway, nextTurn, startTurns, syncTurns, type TurnState } from "../../engine/turns";
import { plainLetters, WORDS, type ForcaWord } from "./words";

/** A última jogada, para todos entenderem o que acabou de acontecer. */
export interface ForcaMove {
  userId: string;
  kind: "hit" | "miss" | "word" | "wrongWord" | "timeout" | "away";
  letter?: string;
  count?: number;
  word?: string;
}

export interface ForcaState extends TurnState {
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
  roundIndex: number;
  rounds: number;
  finished: boolean;
  solverId: string | null;
  correctBy: Record<string, number>;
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
    const rules = normalizeSettings("forca", settings);
    const difficulty = rules.difficulty as Difficulty;
    const picked = pickWord(ctx, difficulty);
    const word = plainLetters(picked.word);
    const rotation = seats.length > 0 ? (roundIndex - 1) % seats.length : 0;

    return {
      ...startTurns(ctx, seats, Number(rules.turnSeconds), now, rotation),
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
      maxErrors: Number(rules.maxErrors),
      roundIndex,
      rounds: Number(rules.rounds),
      finished: false,
      solverId: null,
      correctBy: zeros(seats.map((seat) => seat.userId)),
    };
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
    if (currentPlayer(state) !== byUserId) return { state, error: "NOT_YOUR_TURN" };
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
    armTurn(this.ctx, state, now);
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
    if (state.errors >= state.maxErrors) {
      this.finish(state);
      return { state, roundOver: true };
    }
    nextTurn(this.ctx, state, now);
    return { state };
  }

  onPresence(state: ForcaState, seats: PlayerSeat[], now: number): ActionResult<ForcaState> {
    if (state.finished) return { state };
    for (const seat of seats) if (seat.connected) state.correctBy[seat.userId] ??= 0;
    syncTurns(this.ctx, state, seats, now);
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
    const userId = currentPlayer(state);
    if (isAway(state, userId)) {
      // Cair da sala não é errar: a mesa segue sem gastar um erro.
      state.lastMove = { userId, kind: "away" };
      nextTurn(this.ctx, state, now);
      return { state };
    }
    return this.miss(state, { userId, kind: "timeout" }, now);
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
      turnUserId: currentPlayer(state),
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
    // Quem saiu no meio mantém o que já tinha feito.
    for (const [userId, correct] of Object.entries(state.correctBy)) points[userId] = correct * 10;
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