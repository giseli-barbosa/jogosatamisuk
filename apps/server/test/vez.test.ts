// Fila da vez com gente caindo, voltando, sentando e saindo.
import { test } from "node:test";
import assert from "node:assert/strict";
import { AWAY_MS } from "../src/engine/turns";
import forca from "../src/plugins/forca";
import memoria from "../src/plugins/memoria";

const T0 = 1_000_000;
const seat = (userId: string, connected = true) => ({
  userId, displayName: userId, avatarId: "pawn-01", ready: true, connected, score: 0,
});
const table = (spec: string) => spec.split("").map((id) => seat(id.toLowerCase(), id === id.toLowerCase()));

/** Maiúscula é quem está desconectado: "aBc" tem o b fora do ar. */
function round(plugin: any, spec: string) {
  const timers = new Map<string, number>();
  const ctx = {
    rng: { int: () => 0 },
    setTimer: (ms: number, id: string) => void timers.set(id, ms),
    clearTimer: (id: string) => void timers.delete(id),
  };
  const state = plugin.init(ctx, table(spec), { turnSeconds: 40, pairs: 6 }, 1, T0);
  return {
    state, timers,
    turn: () => plugin.publicState(state, "a").turnUserId,
    presence: (next: string, at = T0 + 1000) => plugin.onPresence(state, table(next), at),
    fire: (id: string, at = T0 + 2000) => plugin.onTimer(state, id, at),
  };
}

test("quem cai na própria vez tem 10 segundos; passar o tempo não conta erro", () => {
  const { state, timers, turn, presence, fire } = round(forca, "abc");
  presence("Abc");
  assert.equal(state.deadlineAt, T0 + 1000 + AWAY_MS);
  assert.equal(timers.get("turn"), AWAY_MS);
  fire("turn", T0 + 11_000);
  assert.deepEqual([turn(), state.errors, state.lastMove], ["b", 0, { userId: "a", kind: "away" }]);
});

test("quem volta a tempo recupera o prazo que tinha, sem ganhar mais", () => {
  const { state, timers, turn, presence } = round(forca, "ab");
  presence("Ab");
  presence("ab", T0 + 5000);
  assert.deepEqual([turn(), state.deadlineAt, timers.get("turn")], ["a", T0 + 40_000, 35_000]);
  presence("ab", T0 + 6000);
  assert.equal(state.deadlineAt, T0 + 40_000, "presença dos outros não mexe no prazo");
});

test("a vez pula quem está desconectado", () => {
  const { turn, presence, fire } = round(forca, "abc");
  presence("aBc");
  fire("turn");
  assert.equal(turn(), "c");
});

test("sair passa a vez ao próximo; sair quem já jogou não muda a vez; quem senta joga por último", () => {
  const { state, turn, presence, fire } = round(memoria, "abc");
  presence("bc");
  assert.equal(turn(), "b");
  fire("turn");
  assert.equal(turn(), "c");
  presence("cd");
  assert.equal(turn(), "c");
  presence("cde");
  const order = [turn()];
  for (let i = 0; i < 3; i += 1) { fire("turn"); order.push(turn()); }
  assert.deepEqual(order, ["c", "d", "e", "c"]);
  assert.deepEqual(state.pairsBy, { a: 0, b: 0, c: 0, d: 0, e: 0 });
});

test("quem está fora desde antes da rodada só entra no placar quando aparece", () => {
  for (const plugin of [forca, memoria]) {
    const { state, turn, presence } = round(plugin, "a");
    const board = () => Object.keys(state.correctBy ?? state.pairsBy);
    presence("aZ");
    assert.deepEqual([board(), state.turnOrder], [["a"], ["a"]]);
    presence("az");
    assert.deepEqual([board(), turn()], [["a", "z"], "a"]);
  }
});

test("Memória: cair com duas cartas viradas não interrompe a conferência", () => {
  const { state, timers, turn, presence, fire } = round(memoria, "ab");
  const second = state.faces.lastIndexOf(state.faces[0]);
  for (const cardId of [0, second]) memoria.applyAction(state, { type: "flipCard", cardId }, "a", T0 + 500);
  presence("Ab");
  assert.equal(timers.has("turn"), false);
  fire("resolve");
  assert.deepEqual([state.pairsBy.a, turn(), timers.get("turn")], [1, "a", AWAY_MS]);
});
