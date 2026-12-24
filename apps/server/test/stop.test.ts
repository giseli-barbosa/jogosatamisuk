// apps/server/test/stop.test.ts
import { test } from "node:test";
import assert from "node:assert/strict";
import stop, { STOP_FLUSH_GRACE_MS, type StopState } from "../src/plugins/stop";

const ctx = { rng: { int: () => 0 }, setTimer: () => {}, clearTimer: () => {} };
const T0 = 1_000_000;

function newRound(players: string[], categories = ["Nome", "Cidade"]): StopState {
  const seats = players.map((userId) => ({
    userId, displayName: userId, avatarId: "pawn-01", ready: true, connected: true, score: 0,
  }));
  return stop.init(ctx, seats, { categories }, 1, T0);
}

function act(state: StopState, by: string, action: { type: string; [key: string]: unknown }, at = T0 + 1000) {
  return stop.applyAction(state, action, by, at);
}

function finish(state: StopState) {
  stop.onTimer!(state, "review", T0 + 99_000);
  return stop.roundResult(state)!;
}

test("pontua 10 para única, 5 para repetida (ignora acento e maiúscula) e 0 para vazia", () => {
  const state = newRound(["a", "b", "c"]);
  act(state, "a", { type: "submitAnswers", answers: { Nome: "Ágata", Cidade: "Aracaju" } });
  act(state, "b", { type: "submitAnswers", answers: { Nome: "agata" } });
  act(state, "c", { type: "submitAnswers", answers: { Nome: "Ana" } });
  assert.deepEqual(finish(state).points, { a: 15, b: 5, c: 10 });
});

test("com 3 jogadores, são precisos 2 votos para anular", () => {
  const state = newRound(["a", "b", "c"]);
  act(state, "a", { type: "submitAnswers", answers: { Nome: "Ana" } });
  act(state, "b", { type: "callStop" });
  act(state, "b", { type: "challenge", targetUserId: "a", category: "Nome" });
  act(state, "b", { type: "challenge", targetUserId: "a", category: "Nome" });
  assert.equal(finish({ ...state, finished: false }).points.a, 10);
  act(state, "c", { type: "challenge", targetUserId: "a", category: "Nome" });
  assert.equal(finish(state).points.a, 0);
});

test("aceita o último rascunho logo depois do STOP", () => {
  const state = newRound(["a", "b"]);
  act(state, "b", { type: "callStop" }, T0 + 5000);
  const late = act(state, "a", { type: "submitAnswers", answers: { Nome: "Ana" } }, T0 + 5000 + STOP_FLUSH_GRACE_MS);
  assert.equal(late.error, undefined);
  assert.equal(state.answers.a.Nome, "Ana");
});

test("recusa rascunho depois da janela", () => {
  const state = newRound(["a", "b"]);
  act(state, "b", { type: "callStop" }, T0 + 5000);
  const late = act(state, "a", { type: "submitAnswers", answers: { Nome: "Ana" } }, T0 + 5001 + STOP_FLUSH_GRACE_MS);
  assert.equal(late.error, "INVALID_ACTION");
});

test("quem já entregou não muda a resposta na janela", () => {
  const state = newRound(["a", "b"]);
  act(state, "a", { type: "submitAnswers", answers: { Nome: "Ana" }, lock: true });
  act(state, "b", { type: "callStop" });
  act(state, "a", { type: "submitAnswers", answers: { Nome: "Alice" } });
  assert.equal(state.answers.a.Nome, "Ana");
});
