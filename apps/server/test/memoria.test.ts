import { test } from "node:test";
import assert from "node:assert/strict";
import { randomInt } from "node:crypto";
import { DIFFICULTIES, MEMORIA_COLORS, MEMORIA_FIGURES } from "@jogos/shared";
import memoria, { type MemoriaState } from "../src/plugins/memoria";
import { pickFaces } from "../src/plugins/memoria/faces";

const timers = new Map<string, number>();
const ctx = {
  rng: { int: (max: number) => randomInt(max) },
  setTimer: (ms: number, id: string) => void timers.set(id, ms),
  clearTimer: (id: string) => void timers.delete(id),
};
const T0 = 1_000_000;
const seat = (userId: string) => ({
  userId, displayName: userId, avatarId: "pawn-01", ready: true, connected: true, score: 0,
});
const newRound = (settings: Record<string, unknown> = {}): MemoriaState =>
  memoria.init(ctx, ["a", "b"].map(seat), settings, 1, T0);
const flip = (state: MemoriaState, userId: string, cardId: number) =>
  memoria.applyAction(state, { type: "flipCard", cardId }, userId, T0 + 1000);

const parse = (face: string) => {
  const [figure, color, details] = face.split(":");
  return { figure, color: Number(color), details };
};
const distance = (a: string, b: string) => Array.from(a).filter((digit, i) => digit !== b[i]).length;

test("todos os níveis dão figuras diferentes, de 6 a 24 pares", () => {
  for (const level of DIFFICULTIES) {
    for (let pairs = 6; pairs <= 24; pairs += 2) {
      const faces = pickFaces(level, pairs, ctx.rng.int);
      assert.equal(faces.length, pairs, level + " com " + pairs);
      assert.equal(new Set(faces).size, pairs, level + " com " + pairs + " repetiu figura");
    }
  }
});

test("os desenhos usam uma figura só, com cores e detalhes que a tela conhece", () => {
  for (const level of ["MEDIA", "DIFICIL", "MUITO_DIFICIL"] as const) {
    const cards = pickFaces(level, 24, ctx.rng.int).map(parse);
    assert.equal(new Set(cards.map((card) => card.figure)).size, 1);
    assert.ok((MEMORIA_FIGURES as readonly string[]).includes(cards[0].figure));
    assert.equal(new Set(cards.map((card) => card.color)).size, level === "MEDIA" ? MEMORIA_COLORS.length : 1);
    for (const card of cards) {
      assert.ok(card.color >= 0 && card.color < MEMORIA_COLORS.length);
      assert.match(card.details, /^[0-2]{5}$/);
    }
  }
});

test("Média e Difícil: duas cartas diferentes têm pelo menos 2 detalhes diferentes", () => {
  for (const level of ["MEDIA", "DIFICIL"] as const) {
    const cards = pickFaces(level, 24, ctx.rng.int).map(parse);
    cards.forEach((a, i) => cards.slice(i + 1).forEach((b) => assert.ok(distance(a.details, b.details) >= 2)));
  }
});

test("Muito difícil: cada carta tem outra que muda um detalhe só", () => {
  for (const pairs of [6, 24]) {
    const cards = pickFaces("MUITO_DIFICIL", pairs, ctx.rng.int).map(parse);
    for (const a of cards) assert.ok(cards.some((b) => distance(a.details, b.details) === 1));
  }
});

test("cada figura aparece em duas cartas, e nível desconhecido vira Fácil", () => {
  const state = newRound({ pairs: 8, difficulty: "MUITO_DIFICIL" });
  assert.equal(state.faces.length, 16);
  for (const face of state.faces) assert.equal(state.faces.filter((other) => other === face).length, 2);
  assert.equal(newRound({ difficulty: "IMPOSSIVEL" }).difficulty, "FACIL");
  assert.equal(newRound().difficulty, "FACIL");
});

test("carta fechada não revela a figura, e desenhos parecidos ficam mais tempo virados", () => {
  for (const [difficulty, ms] of [["FACIL", 900], ["MUITO_DIFICIL", 1800]] as const) {
    const state = newRound({ pairs: 6, difficulty });
    flip(state, "a", 0);
    const other = state.faces.findIndex((face) => face !== state.faces[0]);
    flip(state, "a", other);
    const view = memoria.publicState(state, "b") as any;
    assert.equal(view.difficulty, difficulty);
    for (const card of view.cards) {
      assert.equal(card.face, card.id === 0 || card.id === other ? state.faces[card.id] : null);
    }
    assert.equal(timers.get("resolve"), ms);
    memoria.onTimer!(state, "resolve", T0);
    assert.equal((memoria.publicState(state, "a") as any).turnUserId, "b", "errou: passa a vez");
  }
});

test("par certo fica aberto e mantém a vez", () => {
  const state = newRound({ pairs: 6, difficulty: "DIFICIL" });
  const pair = state.faces.lastIndexOf(state.faces[0]);
  flip(state, "a", 0);
  flip(state, "a", pair);
  memoria.onTimer!(state, "resolve", T0);
  const view = memoria.publicState(state, "b") as any;
  assert.equal(view.cards[pair].found, true);
  assert.equal(view.turnUserId, "a");
  assert.equal(view.pairsFound, 1);
});

test("encerrar a rodada durante a conferência não descarta o par já virado", () => {
  const state = newRound({ pairs: 6 });
  flip(state, "a", 0);
  flip(state, "a", state.faces.indexOf(state.faces[0], 1));
  assert.equal(memoria.onTimer!(state, "force", T0 + 1100).roundOver, true);
  assert.deepEqual(memoria.roundResult(state)!.points, { a: 10, b: 0 });
});
