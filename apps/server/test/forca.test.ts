import { test } from "node:test";
import assert from "node:assert/strict";
import { DIFFICULTIES, type Difficulty } from "@jogos/shared";
import forca, { type ForcaState } from "../src/plugins/forca";
import { plainLetters, WORDS } from "../src/plugins/forca/words";

const T0 = 1_000_000;
const newCtx = (used = new Set<string>()) => ({ rng: { int: () => 0 }, used, setTimer: () => {}, clearTimer: () => {} });

const seat = (userId: string) => ({
  userId, displayName: userId, avatarId: "pawn-01", ready: true, connected: true, score: 0,
});

/** Rodada com uma palavra escolhida pelo teste. */
function newRound(display: string, maxErrors = 6): ForcaState {
  const state = forca.init(newCtx(), ["a", "b"].map(seat), { maxErrors }, 1, T0);
  const word = plainLetters(display);
  return Object.assign(state, { display: display.toUpperCase(), word, revealed: Array.from(word, () => false) });
}

const act = (state: ForcaState, userId: string, action: any) => forca.applyAction(state, action, userId, T0 + 1000);
const letter = (state: ForcaState, userId: string, value: string) => act(state, userId, { type: "guessLetter", letter: value });
const word = (state: ForcaState, userId: string, value: unknown) => act(state, userId, { type: "guessWord", word: value });
const view = (state: ForcaState) => forca.publicState(state, "a") as any;

test("banco de palavras: 5 níveis, sem repetição, com tema e explicação que não entrega a palavra", () => {
  assert.equal(DIFFICULTIES.length, 5);
  const seen = new Set<string>();
  for (const level of DIFFICULTIES) {
    assert.ok(WORDS[level].length >= 30, level + " tem poucas palavras");
    for (const entry of WORDS[level]) {
      const plain = plainLetters(entry.word);
      assert.equal(plain.length, Array.from(entry.word).length, entry.word + ": só letras");
      assert.equal(seen.has(plain), false, entry.word + " repetida");
      seen.add(plain);
      assert.ok(entry.theme.length > 2 && entry.hint.length > 10, entry.word + " sem tema ou explicação");
      assert.equal(plainLetters(entry.hint).includes(plain), false, "a explicação de " + entry.word + " a entrega");
    }
  }
});

test("o nível escolhido decide a palavra, e um nível desconhecido vira Média", () => {
  const drawn = (difficulty: unknown) => forca.init(newCtx(), [seat("a")], { difficulty }, 1, T0);
  for (const level of DIFFICULTIES) {
    const state = drawn(level);
    assert.equal(state.difficulty, level);
    assert.equal(state.display, WORDS[level][0].word.toUpperCase());
  }
  assert.equal(drawn("IMPOSSIVEL").difficulty, "MEDIA");
});

test("a palavra não se repete na sala até o nível se esgotar", () => {
  const ctx = newCtx();
  const level: Difficulty = "MUITO_DIFICIL";
  const draw = () => forca.init(ctx, [seat("a")], { difficulty: level }, 1, T0).display;
  const first = WORDS[level].map(draw);
  assert.equal(new Set(first).size, WORDS[level].length);
  assert.ok(first.includes(draw()), "recomeça em vez de travar");
});

test("o tema aparece desde o início; a explicação, só com metade dos erros gasta", () => {
  const state = newRound("âncora", 5);
  assert.equal(view(state).theme, state.theme);
  assert.equal(view(state).hint, null);
  letter(state, "a", "X");
  letter(state, "b", "Y");
  assert.equal(view(state).hint, null, "2 de 5");
  letter(state, "a", "Z");
  assert.equal(view(state).hint, state.hint, "3 de 5");
  assert.equal(view(state).hintAt, 3, "a tela avisa quando a dica abre");
  assert.equal(view(state).word, null, "a palavra continua escondida");
  assert.equal(JSON.stringify(view(state)).includes("NCORA"), false);
});

test("letra sem acento revela a letra com acento", () => {
  const state = newRound("ação");
  letter(state, "a", "a");
  assert.equal(view(state).masked, "A _ Ã _");
  assert.deepEqual(view(state).lastMove, { userId: "a", kind: "hit", letter: "A", count: 2 });
  letter(state, "a", "ç");
  assert.equal(view(state).masked, "A Ç Ã _");
});

test("arriscar a palavra certa rende as letras que faltavam mais o bônus", () => {
  const state = newRound("arara");
  letter(state, "a", "A");
  letter(state, "a", "X");
  assert.equal(word(state, "a", "arara").error, "NOT_YOUR_TURN");
  assert.equal(word(state, "b", " Arára ").roundOver, true);
  assert.deepEqual(forca.roundResult(state)!.points, { a: 10, b: 10 + 50 });
  assert.equal(view(state).word, "ARARA");
  assert.equal(view(state).solverId, "b");
  assert.equal(view(state).hint, state.hint, "no fim a explicação sempre aparece");
});

test("arriscar a palavra errada custa um erro e a vez; com outro tamanho não custa nada", () => {
  const state = newRound("arara");
  assert.equal(word(state, "a", "ara").error, "WRONG_LENGTH");
  assert.equal(word(state, "a", undefined).error, "WRONG_LENGTH");
  assert.equal(state.errors, 0);
  assert.equal(view(state).turnUserId, "a");
  assert.equal(word(state, "a", "amora").error, undefined);
  assert.equal(state.errors, 1);
  assert.equal(view(state).turnUserId, "b");
  assert.deepEqual(view(state).lastMove, { userId: "a", kind: "wrongWord", word: "AMORA" });
});

test("com a dica aberta o bônus de quem resolve cai para 25", () => {
  const state = newRound("arara", 4);
  letter(state, "a", "X");
  letter(state, "b", "Y");
  assert.equal(view(state).bonus, 0, "sem quem resolva não há bônus");
  word(state, "a", "arara");
  assert.equal(forca.roundResult(state)!.points.a, 20 + 25);
  assert.equal(view(state).bonus, 25, "a tela conta o mesmo bônus que o placar");
});

test("resolver sem nenhum erro continua sendo rodada perfeita", () => {
  const state = newRound("ovo");
  letter(state, "a", "O");
  assert.equal(letter(state, "a", "V").roundOver, true);
  const result = forca.roundResult(state)!;
  assert.deepEqual(result.points, { a: 20 + 50 + 30, b: 0 });
  assert.equal(view(state).bonus, 50 + 30);
  assert.equal(result.summary!.perfect, true);
  assert.equal(result.summary!.solverId, "a");
});

test("perder o tempo passa a vez, conta um erro e aparece como última jogada", () => {
  const state = newRound("ovo", 4);
  forca.onTimer!(state, "turn", T0);
  assert.deepEqual(view(state).lastMove, { userId: "a", kind: "timeout" });
  assert.equal(view(state).turnUserId, "b");
  for (const id of ["b", "a"]) letter(state, id, id === "b" ? "X" : "Y");
  assert.equal(letter(state, "b", "Z").roundOver, true, "enforcado no limite");
  assert.equal(view(state).word, "OVO");
  assert.equal(view(state).solverId, null);
});
