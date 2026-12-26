// apps/server/src/plugins/stop/index.ts
import {
  GAME_META,
  normalizeAnswer,
  normalizeSettings,
  STOP_IDLE_SECONDS,
  type PlayerSeat,
} from "@jogos/shared";
import type {
  ActionResult,
  GameAction,
  GameContext,
  GamePlugin,
  RoundResult,
} from "../../engine/GamePlugin";
import { AWAY_MS } from "../../engine/turns";

/** Voto sobre uma palavra dentro de uma categoria. `word` vem normalizada. */
export interface StopVote {
  by: string;
  cat: string;
  word: string;
  valid: boolean;
}

export interface StopState {
  game: "stop";
  letter: string;
  categories: string[];
  players: string[];
  answers: Record<string, Record<string, string>>;
  submitted: string[];
  locked: string[];
  phase: "ANSWERING" | "REVIEW";
  stopCalledBy: string | null;
  deadlineAt: number;
  reviewStartedAt: number;
  reviewDeadlineAt: number;
  roundSeconds: number;
  reviewSeconds: number;
  minAnswers: number;
  /** O mínimo de respostas deixou de valer nesta rodada. */
  stopReleased: boolean;
  votes: StopVote[];
  /** Quem estava na mesa quando a revisão começou. */
  voters: string[];
  done: string[];
  seated: string[];
  online: string[];
  /** Até quando a revisão espera por quem caiu durante ela. */
  awayUntil: Record<string, number>;
  /** Guardados aqui para continuar mostrando as palavras de quem saiu. */
  names: Record<string, string>;
  roundIndex: number;
  finished: boolean;
}

// Janela para receber o último rascunho de quem digitava quando a revisão começou.
export const STOP_FLUSH_GRACE_MS = 1500;
// Sem ninguém escrever por este tempo, o STOP é liberado para todos.
export const STOP_IDLE_MS = STOP_IDLE_SECONDS * 1000;
// Tempo garantido para votar depois de uma contestação, e o quanto a revisão pode crescer por isso.
export const STOP_VOTE_MS = 15_000;
export const STOP_REVIEW_EXTRA_MS = 60_000;

const LETTERS = "ABCDEFGHILMNOPRSTUV";

/** Sorteia uma letra que ainda não saiu na sala. Quando todas saíram, recomeça sem repetir as desta partida. */
function pickLetter(ctx: GameContext, roundIndex: number): string {
  const used = ctx.used ?? new Set<string>();
  let pool = Array.from(LETTERS).filter((letter) => !used.has(letter));
  if (pool.length === 0) {
    // As últimas da lista são as das rodadas anteriores desta partida.
    for (const letter of Array.from(used).slice(0, used.size - (roundIndex - 1))) used.delete(letter);
    pool = Array.from(LETTERS).filter((letter) => !used.has(letter));
  }
  const letter = pool[ctx.rng.int(pool.length)];
  used.add(letter);
  return letter;
}

function cleanAnswer(value: unknown): string {
  return String(value ?? "")
    .replace(/[\u0000-\u001f]/g, "")
    .trim()
    .slice(0, 40);
}

function emptyAnswers(players: string[]): Record<string, Record<string, string>> {
  const out: Record<string, Record<string, string>> = {};
  for (let i = 0; i < players.length; i += 1) out[players[i]] = {};
  return out;
}

function wordOf(state: StopState, userId: string, category: string): string {
  return normalizeAnswer(state.answers[userId]?.[category] ?? "");
}

function countAnswers(state: StopState, userId: string): number {
  return state.categories.filter((category) => wordOf(state, userId, category).length > 0).length;
}

/** Situação de uma palavra. A contestação está aberta enquanto houver algum "Não vale". */
function tally(state: StopState, cat: string, word: string) {
  const authors = state.players.filter((userId) => wordOf(state, userId, cat) === word);
  const jurors = state.voters.filter((userId) => state.online.includes(userId) && !authors.includes(userId));
  const votes = state.votes.filter((vote) => vote.cat === cat && vote.word === word && jurors.includes(vote.by));
  const against = votes.filter((vote) => !vote.valid).length;
  // Cada autor além do primeiro defende a palavra que também escreveu.
  const favor = votes.length - against + Math.max(0, authors.length - 1);
  const needed = Math.max(Math.min(2, jurors.length), favor + 1);
  return { cat, authors, jurors, against, favor, missing: Math.max(0, needed - against), annulled: against >= needed };
}

function openContests(state: StopState) {
  const seen = new Set<string>();
  const out: (ReturnType<typeof tally> & { word: string })[] = [];
  for (const { cat, word } of state.votes) {
    const key = cat + "|" + word;
    if (seen.has(key)) continue;
    seen.add(key);
    const contest = tally(state, cat, word);
    if (contest.against > 0 && contest.authors.length > 0) out.push({ ...contest, word });
  }
  return out;
}

function scoreRound(state: StopState): {
  points: Record<string, number>;
  breakdown: Record<string, Record<string, number>>;
  invalid: string[];
} {
  const invalid = new Set<string>();
  for (const contest of openContests(state)) {
    if (contest.annulled) contest.authors.forEach((userId) => invalid.add(userId + "|" + contest.cat));
  }

  const points: Record<string, number> = {};
  const breakdown: Record<string, Record<string, number>> = {};
  for (let i = 0; i < state.players.length; i += 1) {
    points[state.players[i]] = 0;
    breakdown[state.players[i]] = {};
  }

  for (let c = 0; c < state.categories.length; c += 1) {
    const category = state.categories[c];
    const groups = new Map<string, string[]>();
    for (let p = 0; p < state.players.length; p += 1) {
      const userId = state.players[p];
      const raw = state.answers[userId] ? state.answers[userId][category] ?? "" : "";
      if (!raw) continue;
      if (invalid.has(userId + "|" + category)) continue;
      const key = normalizeAnswer(raw);
      if (!key) continue;
      const bucket = groups.get(key);
      if (bucket) bucket.push(userId);
      else groups.set(key, [userId]);
    }
    const buckets = Array.from(groups.values());
    for (let b = 0; b < buckets.length; b += 1) {
      const bucket = buckets[b];
      const value = bucket.length === 1 ? 10 : 5;
      for (let u = 0; u < bucket.length; u += 1) {
        const userId = bucket[u];
        points[userId] += value;
        breakdown[userId][category] = value;
      }
    }
  }

  return { points, breakdown, invalid: Array.from(invalid.values()) };
}

class StopPlugin implements GamePlugin<StopState> {
  slug = "stop";
  maxPlayers = 8;
  defaultSettings: Record<string, unknown> = Object.assign({}, GAME_META.stop.defaults);
  ctx?: GameContext;

  init(
    ctx: GameContext,
    seats: PlayerSeat[],
    settings: Record<string, unknown>,
    roundIndex: number,
    now: number
  ): StopState {
    this.ctx = ctx;
    const players = seats.map((seat) => seat.userId);
    const rules = normalizeSettings("stop", settings);
    const roundSeconds = Number(rules.roundSeconds);
    const reviewSeconds = Number(rules.reviewSeconds);
    const minAnswers = Number(rules.minAnswers);
    const categories = rules.categories as string[];
    const state: StopState = {
      game: "stop",
      letter: pickLetter(ctx, roundIndex),
      categories,
      players,
      answers: emptyAnswers(players),
      submitted: [],
      locked: [],
      phase: "ANSWERING",
      stopCalledBy: null,
      deadlineAt: now + roundSeconds * 1000,
      reviewStartedAt: 0,
      reviewDeadlineAt: 0,
      roundSeconds,
      reviewSeconds,
      minAnswers,
      stopReleased: minAnswers === 0,
      votes: [],
      voters: [],
      done: [],
      seated: players.slice(),
      online: players.slice(),
      awayUntil: {},
      names: Object.fromEntries(seats.map((seat) => [seat.userId, seat.displayName])),
      roundIndex,
      finished: false,
    };
    ctx.setTimer(roundSeconds * 1000, "round");
    if (!state.stopReleased) ctx.setTimer(STOP_IDLE_MS, "idle");
    return state;
  }

  private startReview(state: StopState, now: number, by: string | null): void {
    state.phase = "REVIEW";
    state.stopCalledBy = by;
    state.voters = state.seated.slice();
    state.reviewStartedAt = now;
    state.reviewDeadlineAt = now + state.reviewSeconds * 1000;
    if (this.ctx) {
      this.ctx.clearTimer("round");
      this.ctx.clearTimer("idle");
      this.ctx.setTimer(state.reviewSeconds * 1000, "review");
      // Quem caiu pouco antes do STOP ainda está no prazo de voltar.
      const wait = Math.max(0, ...state.voters.filter((id) => !state.online.includes(id)).map((id) => (state.awayUntil[id] ?? 0) - now));
      if (wait > 0) this.ctx.setTimer(wait, "away");
    }
  }

  private finish(state: StopState): void {
    state.finished = true;
    if (this.ctx) {
      this.ctx.clearTimer("round");
      this.ctx.clearTimer("idle");
      this.ctx.clearTimer("review");
    }
  }

  /** Grava as respostas e, se algo mudou de verdade, recomeça a contagem do silêncio. */
  private record(state: StopState, userId: string, incoming: Record<string, unknown>): void {
    const mine = state.answers[userId] ?? {};
    let changed = false;
    for (const category of state.categories) {
      if (!Object.prototype.hasOwnProperty.call(incoming, category)) continue;
      const value = cleanAnswer(incoming[category]);
      if (value === (mine[category] ?? "")) continue;
      mine[category] = value;
      changed = true;
    }
    state.answers[userId] = mine;
    if (changed && state.phase === "ANSWERING" && !state.stopReleased) this.ctx?.setTimer(STOP_IDLE_MS, "idle");
  }

  /** Avança quando todos os que ainda estão na mesa entregaram ou, na revisão, deram "Pronto". */
  private advance(state: StopState, now: number): ActionResult<StopState> {
    if (state.phase === "ANSWERING") {
      if (state.seated.length > 0 && state.seated.every((id) => state.locked.includes(id))) {
        this.startReview(state, now, null);
      }
      return { state };
    }
    const voting = state.voters.filter(
      (id) => state.online.includes(id) || (state.seated.includes(id) && now < (state.awayUntil[id] ?? 0))
    );
    if (voting.length === 0 || !voting.every((id) => state.done.includes(id))) return { state };
    this.finish(state);
    return { state, roundOver: true };
  }

  private castVote(state: StopState, action: GameAction, by: string, valid: boolean, now: number): string | null {
    if (state.phase !== "REVIEW") return "INVALID_ACTION";
    if (now > state.reviewDeadlineAt) return "ROUND_EXPIRED";
    if (!state.voters.includes(by)) return "INVALID_ACTION";
    const cat = String(action.category ?? "");
    if (!state.categories.includes(cat)) return "INVALID_ACTION";
    const word = wordOf(state, String(action.targetUserId ?? ""), cat);
    if (!word || wordOf(state, by, cat) === word) return "INVALID_ACTION";

    const open = tally(state, cat, word).against > 0;
    if (!open) {
      if (valid) return "INVALID_ACTION";
      const limit = state.reviewStartedAt + state.reviewSeconds * 1000 + STOP_REVIEW_EXTRA_MS;
      if (limit - now < STOP_VOTE_MS) return "TOO_LATE";
      if (state.reviewDeadlineAt - now < STOP_VOTE_MS) {
        state.reviewDeadlineAt = now + STOP_VOTE_MS;
        this.ctx?.setTimer(STOP_VOTE_MS, "review");
      }
      state.done = [];
    }
    state.votes = state.votes.filter((vote) => vote.by !== by || vote.cat !== cat || vote.word !== word);
    state.votes.push({ by, cat, word, valid });
    return null;
  }

  applyAction(
    state: StopState,
    action: GameAction,
    byUserId: string,
    now: number
  ): ActionResult<StopState> {
    if (state.finished) return { state, error: "ROUND_EXPIRED" };
    if (!state.players.includes(byUserId)) return { state, error: "NOT_SEATED" };

    if (action.type === "submitAnswers") {
      const lateFlush = state.phase === "REVIEW" && now - state.reviewStartedAt <= STOP_FLUSH_GRACE_MS;
      if (state.phase !== "ANSWERING" && !lateFlush) return { state, error: "INVALID_ACTION" };
      if (!lateFlush && now > state.deadlineAt) return { state, error: "ROUND_EXPIRED" };
      if (state.locked.includes(byUserId)) return { state, error: "INVALID_ACTION" };
      const incoming = action.answers;
      if (typeof incoming !== "object" || incoming === null) return { state, error: "INVALID_ACTION" };
      this.record(state, byUserId, incoming as Record<string, unknown>);
      if (!state.submitted.includes(byUserId)) state.submitted.push(byUserId);
      if (action.lock === true && !lateFlush) {
        state.locked.push(byUserId);
        return this.advance(state, now);
      }
      return { state };
    }

    if (action.type === "callStop") {
      if (state.phase !== "ANSWERING") return { state, error: "INVALID_ACTION" };
      // O rascunho pode não ter sido salvo ainda: conta o que veio junto com o pedido.
      if (typeof action.answers === "object" && action.answers !== null && !state.locked.includes(byUserId)) {
        this.record(state, byUserId, action.answers as Record<string, unknown>);
      }
      if (!state.stopReleased && countAnswers(state, byUserId) < state.minAnswers) {
        return { state, error: "TOO_FEW_ANSWERS" };
      }
      this.startReview(state, now, byUserId);
      return { state };
    }

    if (action.type === "challenge" || action.type === "vote") {
      const valid = action.type === "vote" && action.valid === true;
      const error = this.castVote(state, action, byUserId, valid, now);
      return error ? { state, error } : { state };
    }

    if (action.type === "reviewDone") {
      if (state.phase !== "REVIEW" || !state.voters.includes(byUserId)) return { state, error: "INVALID_ACTION" };
      if (!state.done.includes(byUserId)) state.done.push(byUserId);
      return this.advance(state, now);
    }

    return { state, error: "INVALID_ACTION" };
  }

  onTimer(state: StopState, timerId: string, now: number): ActionResult<StopState> {
    if (state.finished) return { state };

    if (timerId === "round") {
      this.startReview(state, now, null);
      return { state };
    }
    if (timerId === "idle") {
      if (state.phase === "ANSWERING") state.stopReleased = true;
      return { state };
    }
    if (timerId === "away") return this.advance(state, now);
    if (timerId === "review") {
      this.finish(state);
      return { state, roundOver: true };
    }
    if (timerId === "force") {
      if (state.phase === "ANSWERING") {
        this.startReview(state, now, null);
        return { state };
      }
      this.finish(state);
      return { state, roundOver: true };
    }
    return { state };
  }

  onPresence(state: StopState, seats: PlayerSeat[], now: number): ActionResult<StopState> {
    if (state.finished) return { state };
    const wasOnline = state.online;
    state.online = seats.filter((seat) => seat.connected).map((seat) => seat.userId);
    for (const seat of seats) {
      if (!seat.connected && !state.players.includes(seat.userId)) continue;
      state.names[seat.userId] = seat.displayName;
      if (state.players.includes(seat.userId)) continue;
      state.players.push(seat.userId);
      state.answers[seat.userId] = {};
    }
    // Quem está fora desde antes da rodada não segura os outros.
    state.seated = seats.map((seat) => seat.userId).filter((id) => state.players.includes(id));
    // Recarregar a página não pode custar a chance de contestar.
    const dropped = state.seated.filter((id) => wasOnline.includes(id) && !state.online.includes(id));
    for (const id of dropped) state.awayUntil[id] = now + AWAY_MS;
    if (state.phase === "REVIEW" && dropped.length > 0) this.ctx?.setTimer(AWAY_MS, "away");
    return this.advance(state, now);
  }

  publicState(state: StopState, forUserId: string): unknown {
    const base = {
      game: "stop",
      letter: state.letter,
      categories: state.categories.slice(),
      phase: state.phase,
      roundIndex: state.roundIndex,
      deadlineAt: state.deadlineAt,
      reviewDeadlineAt: state.reviewDeadlineAt,
      roundSeconds: state.roundSeconds,
      reviewSeconds: state.reviewSeconds,
      stopCalledBy: state.stopCalledBy,
      submitted: state.submitted.slice(),
      locked: state.locked.slice(),
      finished: state.finished,
    };

    if (state.phase === "ANSWERING") {
      return Object.assign({}, base, {
        minAnswers: state.minAnswers,
        stopReleased: state.stopReleased,
        myAnswers: Object.assign({}, state.answers[forUserId] ?? {}),
      });
    }

    const answers: Record<string, Record<string, string>> = {};
    for (let i = 0; i < state.players.length; i += 1) {
      const userId = state.players[i];
      answers[userId] = Object.assign({}, state.answers[userId] ?? {});
    }
    const contests = openContests(state).map(({ cat, word, authors, against, favor, missing, annulled }) => ({
      cat, authors, against, favor, missing, annulled,
      myVote: state.votes.find((vote) => vote.by === forUserId && vote.cat === cat && vote.word === word)?.valid ?? null,
    }));

    return Object.assign({}, base, {
      answers,
      contests,
      players: state.players.slice(),
      names: Object.assign({}, state.names),
      canVote: state.voters.includes(forUserId) && !state.finished,
      voting: state.voters.filter((id) => state.online.includes(id)),
      done: state.done.slice(),
      breakdown: state.finished ? scoreRound(state).breakdown : null,
    });
  }

  roundResult(state: StopState): RoundResult | null {
    if (!state.finished) return null;
    const scored = scoreRound(state);
    const maxScore = state.categories.length * 10;
    const stopCheio = state.players.filter((userId) => scored.points[userId] === maxScore);
    return {
      points: scored.points,
      detail: {
        letter: state.letter,
        breakdown: scored.breakdown,
        invalid: scored.invalid,
      },
      summary: {
        letter: state.letter,
        maxScore,
        stopCheio,
      },
    };
  }

  isMatchOver(_state: StopState): boolean {
    return false;
  }
}

export const stop = new StopPlugin();
export default stop;