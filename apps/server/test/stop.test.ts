// apps/server/test/stop.test.ts
import { test } from "node:test";
import assert from "node:assert/strict";
import stop, {
  STOP_FLUSH_GRACE_MS, STOP_IDLE_MS, STOP_REVIEW_EXTRA_MS, STOP_VOTE_MS, type StopState,
} from "../src/plugins/stop";

import { AWAY_MS } from "../src/engine/turns";

const timers = new Map<string, number>();
const ctx = {
  rng: { int: () => 0 },
  setTimer: (ms: number, id: string) => void timers.set(id, ms),
  clearTimer: (id: string) => void timers.delete(id),
};
const T0 = 1_000_000;

const seat = (userId: string, connected = true) => ({
  userId, displayName: userId, avatarId: "pawn-01", ready: true, connected, score: 0,
});

function newRound(players: string[], categories = ["Nome", "Cidade"], minAnswers = 0): StopState {
  timers.clear();
  return stop.init(ctx, players.map((id) => seat(id)), { categories, minAnswers, reviewSeconds: 30 }, 1, T0);
}

/** Rodada já na revisão, com uma resposta em "Nome" por jogador. */
function inReview(answers: Record<string, string>): StopState {
  const state = newRound(Object.keys(answers));
  for (const [id, Nome] of Object.entries(answers)) act(state, id, { type: "submitAnswers", answers: { Nome } });
  stop.onTimer!(state, "round", T0);
  return state;
}

const contest = (state: StopState, by: string, targetUserId: string, at = T0 + 1000) =>
  act(state, by, { type: "challenge", targetUserId, category: "Nome" }, at);
const vote = (state: StopState, by: string, targetUserId: string, valid: boolean) =>
  act(state, by, { type: "vote", targetUserId, category: "Nome", valid });
const view = (state: StopState, userId: string) => stop.publicState(state, userId) as any;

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

test("STOP só vale com o mínimo de respostas, contando o que veio junto com o pedido", () => {
  const state = newRound(["a", "b"], ["Nome", "Cidade", "Cor"], 2);
  act(state, "a", { type: "submitAnswers", answers: { Nome: "Ana", Cidade: "   " } });
  assert.equal(act(state, "a", { type: "callStop" }).error, "TOO_FEW_ANSWERS");
  assert.equal(state.phase, "ANSWERING");
  assert.equal(act(state, "a", { type: "callStop", answers: { Cidade: "Aracaju" } }).error, undefined);
  assert.equal(state.phase, "REVIEW");
  assert.equal(state.answers.a.Cidade, "Aracaju");
});

test("o mínimo nunca passa do número de categorias", () => {
  assert.equal(newRound(["a", "b"], ["Nome", "Cidade"], 9).minAnswers, 2);
  assert.equal(newRound(["a", "b"], ["Nome", "Cidade"], -3).stopReleased, true);
});

test("sem ninguém escrever, o STOP é liberado para todos até o fim da rodada", () => {
  const state = newRound(["a", "b"], ["Nome", "Cidade"], 2);
  assert.equal(timers.get("idle"), STOP_IDLE_MS);
  timers.delete("idle");
  act(state, "a", { type: "submitAnswers", answers: { Nome: "Ana" } });
  assert.equal(timers.get("idle"), STOP_IDLE_MS, "escrever recomeça a contagem");
  timers.delete("idle");
  act(state, "a", { type: "submitAnswers", answers: { Nome: " Ana " } });
  assert.equal(timers.has("idle"), false, "reenviar o mesmo texto não conta");

  stop.onTimer!(state, "idle", T0 + STOP_IDLE_MS);
  assert.equal(view(state, "b").stopReleased, true);
  act(state, "a", { type: "submitAnswers", answers: { Nome: "Alice" } });
  assert.equal(timers.has("idle"), false, "não volta a exigir o mínimo");
  assert.equal(act(state, "b", { type: "callStop" }).error, undefined);
});

test("quem entregou não muda respostas, mas pode apertar STOP", () => {
  const state = newRound(["a", "b"], ["Nome", "Cidade"], 1);
  act(state, "a", { type: "submitAnswers", answers: { Nome: "Ana" }, lock: true });
  assert.equal(act(state, "a", { type: "callStop", answers: { Nome: "Alice" } }).error, undefined);
  assert.equal(state.answers.a.Nome, "Ana");
  assert.equal(state.stopCalledBy, "a");
});

test("com 5 jogadores decide quem vota: 2 contra e nenhum a favor derrubam", () => {
  const state = inReview({ a: "Xuxu", b: "Bia", c: "Caio", d: "Davi", e: "Eva" });
  contest(state, "b", "a");
  assert.deepEqual(
    view(state, "c").contests.map(({ against, favor, missing, annulled, myVote }: any) => [against, favor, missing, annulled, myVote]),
    [[1, 0, 1, false, null]]
  );
  vote(state, "c", "a", false);
  assert.equal(view(state, "c").contests[0].annulled, true);
  vote(state, "d", "a", true);
  assert.equal(view(state, "a").contests[0].annulled, true, "2 a 1 ainda derruba");
  vote(state, "e", "a", true);
  assert.equal(finish(state).points.a, 10, "empate mantém a palavra");
});

test("o voto pode mudar, e sem nenhum contra a contestação é retirada", () => {
  const state = inReview({ a: "Ana", b: "Bia", c: "Caio" });
  assert.equal(vote(state, "b", "a", false).error, undefined);
  assert.equal(vote(state, "b", "a", true).error, undefined);
  assert.deepEqual(view(state, "c").contests, []);
  assert.equal(vote(state, "c", "a", true).error, "INVALID_ACTION", "não há contestação para votar");
});

test("a palavra igual cai ou fica para os dois, e quem a escreveu não pode contestar", () => {
  const state = inReview({ a: "Xuxu", b: "xuxú", c: "Caio", d: "Davi" });
  assert.equal(contest(state, "b", "a").error, "INVALID_ACTION");
  assert.equal(contest(state, "a", "a").error, "INVALID_ACTION");
  contest(state, "c", "a");
  assert.equal(view(state, "d").contests[0].favor, 1, "o segundo autor defende a palavra");
  assert.equal(view(state, "d").contests[0].annulled, false);
  vote(state, "d", "b", false);
  assert.deepEqual(finish(state).points, { a: 0, b: 0, c: 10, d: 10 });
});

test("só vota quem estava na mesa no início da revisão e está conectado", () => {
  const state = inReview({ a: "Ana", b: "Bia", c: "Caio" });
  contest(state, "b", "a");
  assert.equal(view(state, "b").contests[0].annulled, false);
  stop.onPresence!(state, [seat("a"), seat("b"), seat("c", false)], T0);
  assert.equal(view(state, "b").contests[0].annulled, true, "com um só votante, um voto basta");
  stop.onPresence!(state, [seat("a"), seat("b"), seat("c"), seat("d")], T0);
  assert.equal(view(state, "b").contests[0].annulled, false, "quem volta conta de novo");
  assert.equal(vote(state, "d", "a", false).error, "INVALID_ACTION", "quem sentou agora não vota");

  stop.onPresence!(state, [seat("a"), seat("c")], T0);
  assert.deepEqual(view(state, "c").contests, [], "o voto de quem saiu não conta");
  assert.equal(view(state, "c").names.b, "b");
  assert.equal(finish(state).points.b, 10, "e a palavra de quem saiu continua valendo");
});

test("contestação no fim garante tempo para votar, até o teto", () => {
  const state = inReview({ a: "Ana", b: "Bia", c: "Caio" });
  const end = state.reviewDeadlineAt;
  contest(state, "b", "a", end - 20_000);
  assert.equal(state.reviewDeadlineAt, end, "havia tempo");
  contest(state, "b", "c", end - 2_000);
  assert.equal(state.reviewDeadlineAt, end - 2_000 + STOP_VOTE_MS);
  assert.equal(timers.get("review"), STOP_VOTE_MS);

  const limit = end + STOP_REVIEW_EXTRA_MS;
  state.reviewDeadlineAt = limit;
  assert.equal(contest(state, "a", "b", limit - STOP_VOTE_MS + 1).error, "TOO_LATE");
  assert.equal(contest(state, "a", "b", limit - STOP_VOTE_MS).error, undefined);
  assert.equal(state.reviewDeadlineAt, limit);
});

test("a revisão acaba quando todos dão Pronto, e contestar desfaz os Pronto", () => {
  const state = inReview({ a: "Ana", b: "Bia", c: "Caio" });
  act(state, "a", { type: "reviewDone" });
  contest(state, "b", "a");
  assert.deepEqual(state.done, []);
  act(state, "a", { type: "reviewDone" });
  act(state, "b", { type: "reviewDone" });
  assert.equal(stop.onPresence!(state, [seat("a"), seat("b"), seat("c", false)], T0).roundOver, undefined, "recarregar não encerra");
  assert.equal(timers.get("away"), AWAY_MS);
  const last = stop.onTimer!(state, "away", T0 + AWAY_MS);
  assert.equal(last.roundOver, true, "quem não volta não segura a revisão");
  assert.deepEqual(view(state, "a").breakdown, { a: {}, b: { Nome: 10 }, c: { Nome: 10 } });
});

test("quem cai logo antes do STOP também tem o prazo para voltar e contestar", () => {
  const state = newRound(["a", "b"]);
  stop.onPresence!(state, [seat("a"), seat("b", false)], T0);
  act(state, "a", { type: "submitAnswers", answers: { Nome: "Ana", Cidade: "Belo Horizonte" }, lock: true });
  stop.onTimer!(state, "round", T0 + 4000);
  assert.equal(state.phase, "REVIEW");
  assert.equal(timers.get("away"), AWAY_MS - 4000);
  assert.equal(act(state, "a", { type: "reviewDone" }, T0 + 4000).roundOver, undefined);
  assert.equal(stop.onTimer!(state, "away", T0 + AWAY_MS).roundOver, true);
});

test("todos entregaram: considera só quem ficou na mesa", () => {
  const state = newRound(["a", "b", "c"]);
  act(state, "a", { type: "submitAnswers", answers: {}, lock: true });
  act(state, "b", { type: "submitAnswers", answers: {}, lock: true });
  stop.onPresence!(state, [seat("a"), seat("b"), seat("c", false)], T0);
  assert.equal(state.phase, "ANSWERING", "quem caiu ainda pode voltar");
  stop.onPresence!(state, [seat("a"), seat("b")], T0);
  assert.equal(state.phase, "REVIEW");
});

test("quem está fora desde antes da rodada não entra nela nem segura os outros", () => {
  const state = newRound(["a", "b"]);
  stop.onPresence!(state, [seat("a"), seat("b"), seat("z", false)], T0);
  assert.deepEqual(state.players, ["a", "b"]);
  act(state, "a", { type: "submitAnswers", answers: {}, lock: true });
  act(state, "b", { type: "submitAnswers", answers: {}, lock: true });
  assert.equal(state.phase, "REVIEW");
});

test("durante o preenchimento ninguém recebe as respostas dos outros", () => {
  const state = newRound(["a", "b"]);
  act(state, "a", { type: "submitAnswers", answers: { Nome: "Ana" } });
  assert.equal(JSON.stringify(view(state, "b")).includes("Ana"), false);
});

test("a letra não se repete na sala até todas saírem", () => {
  // `ctx` sorteia sempre a primeira letra disponível.
  const room = { ...ctx, used: new Set<string>() };
  const draw = () => stop.init(room, [seat("a")], {}, 1, T0).letter;
  const first = Array.from({ length: 19 }, draw);
  assert.equal(new Set(first).size, 19);
  assert.equal(draw(), first[0]);
});

test("se as letras acabam no meio da partida, as que já saíram nela não voltam", () => {
  // As 19 primeiras saem na ordem; depois, o sorteio cai na última disponível, que acabou de sair.
  let draws = 0;
  const room = { ...ctx, rng: { int: (max: number) => (draws++ < 19 ? 0 : max - 1) }, used: new Set<string>() };
  const draw = (round: number) => stop.init(room, [seat("a")], {}, round, T0).letter;
  for (let round = 1; round <= 14; round += 1) draw(round);
  const match = Array.from({ length: 10 }, (_letter, index) => draw(index + 1));
  assert.equal(new Set(match).size, 10);
});
