// apps/server/src/plugins/stop/index.ts
import { GAME_META, STOP_DEFAULT_CATEGORIES, type PlayerSeat } from "@jogos/shared";
import type {
  ActionResult,
  GameAction,
  GameContext,
  GamePlugin,
  RoundResult,
} from "../../engine/GamePlugin";

export interface StopVote {
  target: string;
  cat: string;
  by: string;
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
  reviewDeadlineAt: number;
  roundSeconds: number;
  reviewSeconds: number;
  votes: StopVote[];
  roundIndex: number;
  finished: boolean;
}

// Janela para receber o último rascunho de quem digitava quando a revisão começou.
export const STOP_FLUSH_GRACE_MS = 1500;

const LETTERS = "ABCDEFGHILMNOPRSTUV";

function clamp(value: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, value));
}

function toNumber(value: unknown, fallback: number): number {
  const parsed = Number(value);
  return Number.isFinite(parsed) ? parsed : fallback;
}

function cleanAnswer(value: unknown): string {
  return String(value ?? "")
    .replace(/[\u0000-\u001f]/g, "")
    .trim()
    .slice(0, 40);
}

function normalizeAnswer(value: string): string {
  return value
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/\s+/g, " ")
    .trim();
}

function readCategories(value: unknown): string[] {
  if (!Array.isArray(value)) return STOP_DEFAULT_CATEGORIES.slice();
  const seen = new Set<string>();
  const out: string[] = [];
  for (let i = 0; i < value.length; i += 1) {
    const item = value[i];
    if (typeof item !== "string") continue;
    const trimmed = item.trim().slice(0, 24);
    if (trimmed.length === 0) continue;
    const key = trimmed.toLowerCase();
    if (seen.has(key)) continue;
    seen.add(key);
    out.push(trimmed);
  }
  if (out.length < 2) return STOP_DEFAULT_CATEGORIES.slice();
  return out.slice(0, 12);
}

function emptyAnswers(players: string[]): Record<string, Record<string, string>> {
  const out: Record<string, Record<string, string>> = {};
  for (let i = 0; i < players.length; i += 1) out[players[i]] = {};
  return out;
}

function scoreRound(state: StopState): {
  points: Record<string, number>;
  breakdown: Record<string, Record<string, number>>;
  invalid: string[];
} {
  const eligible = Math.max(0, state.players.length - 1);
  const threshold = Math.floor(eligible / 2) + 1;
  const tally: Record<string, number> = {};
  for (let i = 0; i < state.votes.length; i += 1) {
    const vote = state.votes[i];
    const key = vote.target + "|" + vote.cat;
    tally[key] = (tally[key] ?? 0) + 1;
  }
  const invalid = new Set<string>();
  const tallyKeys = Object.keys(tally);
  for (let i = 0; i < tallyKeys.length; i += 1) {
    if (tally[tallyKeys[i]] >= threshold) invalid.add(tallyKeys[i]);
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
  minPlayers = 2;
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
    const roundSeconds = clamp(Math.floor(toNumber(settings.roundSeconds, 90)), 30, 180);
    const reviewSeconds = clamp(Math.floor(toNumber(settings.reviewSeconds, 30)), 10, 60);
    const state: StopState = {
      game: "stop",
      letter: LETTERS[ctx.rng.int(LETTERS.length)],
      categories: readCategories(settings.categories),
      players,
      answers: emptyAnswers(players),
      submitted: [],
      locked: [],
      phase: "ANSWERING",
      stopCalledBy: null,
      deadlineAt: now + roundSeconds * 1000,
      reviewDeadlineAt: 0,
      roundSeconds,
      reviewSeconds,
      votes: [],
      roundIndex,
      finished: false,
    };
    ctx.setTimer(roundSeconds * 1000, "round");
    return state;
  }

  private startReview(state: StopState, now: number, by: string | null): void {
    state.phase = "REVIEW";
    state.stopCalledBy = by;
    state.reviewDeadlineAt = now + state.reviewSeconds * 1000;
    if (this.ctx) {
      this.ctx.clearTimer("round");
      this.ctx.setTimer(state.reviewSeconds * 1000, "review");
    }
  }

  private finish(state: StopState): void {
    state.finished = true;
    if (this.ctx) {
      this.ctx.clearTimer("round");
      this.ctx.clearTimer("review");
    }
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
      const reviewStartedAt = state.reviewDeadlineAt - state.reviewSeconds * 1000;
      const lateFlush = state.phase === "REVIEW" && now - reviewStartedAt <= STOP_FLUSH_GRACE_MS;
      if (state.phase !== "ANSWERING" && !lateFlush) return { state, error: "INVALID_ACTION" };
      if (!lateFlush && now > state.deadlineAt) return { state, error: "ROUND_EXPIRED" };
      if (state.locked.includes(byUserId)) return { state, error: "INVALID_ACTION" };
      const incoming = action.answers;
      if (typeof incoming !== "object" || incoming === null) return { state, error: "INVALID_ACTION" };
      const record = incoming as Record<string, unknown>;
      const mine = state.answers[byUserId] ?? {};
      for (let i = 0; i < state.categories.length; i += 1) {
        const category = state.categories[i];
        if (Object.prototype.hasOwnProperty.call(record, category)) {
          mine[category] = cleanAnswer(record[category]);
        }
      }
      state.answers[byUserId] = mine;
      if (!state.submitted.includes(byUserId)) state.submitted.push(byUserId);
      if (action.lock === true && !lateFlush) {
        state.locked.push(byUserId);
        if (state.locked.length >= state.players.length) this.startReview(state, now, null);
      }
      return { state };
    }

    if (action.type === "callStop") {
      if (state.phase !== "ANSWERING") return { state, error: "INVALID_ACTION" };
      if (state.stopCalledBy) return { state, error: "INVALID_ACTION" };
      this.startReview(state, now, byUserId);
      return { state };
    }

    if (action.type === "challenge") {
      if (state.phase !== "REVIEW") return { state, error: "INVALID_ACTION" };
      if (now > state.reviewDeadlineAt) return { state, error: "ROUND_EXPIRED" };
      const target = String(action.targetUserId ?? "");
      const category = String(action.category ?? "");
      if (target === byUserId) return { state, error: "INVALID_ACTION" };
      if (!state.players.includes(target)) return { state, error: "INVALID_ACTION" };
      if (!state.categories.includes(category)) return { state, error: "INVALID_ACTION" };
      const answer = state.answers[target] ? state.answers[target][category] ?? "" : "";
      if (!answer) return { state, error: "INVALID_ACTION" };
      for (let i = 0; i < state.votes.length; i += 1) {
        const vote = state.votes[i];
        if (vote.by === byUserId && vote.target === target && vote.cat === category) {
          return { state };
        }
      }
      state.votes.push({ target, cat: category, by: byUserId });
      return { state };
    }

    return { state, error: "INVALID_ACTION" };
  }

  onTimer(state: StopState, timerId: string, now: number): ActionResult<StopState> {
    if (state.finished) return { state };

    if (timerId === "round") {
      this.startReview(state, now, null);
      return { state };
    }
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
        myAnswers: Object.assign({}, state.answers[forUserId] ?? {}),
      });
    }

    const votes: Record<string, number> = {};
    for (let i = 0; i < state.votes.length; i += 1) {
      const vote = state.votes[i];
      const key = vote.target + "|" + vote.cat;
      votes[key] = (votes[key] ?? 0) + 1;
    }
    const answers: Record<string, Record<string, string>> = {};
    for (let i = 0; i < state.players.length; i += 1) {
      const userId = state.players[i];
      answers[userId] = Object.assign({}, state.answers[userId] ?? {});
    }
    const myVotes = state.votes
      .filter((vote) => vote.by === forUserId)
      .map((vote) => ({ target: vote.target, cat: vote.cat, by: vote.by }));

    return Object.assign({}, base, { answers, votes, myVotes });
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