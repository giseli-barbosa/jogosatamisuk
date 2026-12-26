// apps/web/src/features/games/forca/ForcaBoard.tsx
"use client";

import { useEffect, useRef, useState, type FormEvent } from "react";
import { motion } from "framer-motion";
import { DIFFICULTY_LABELS, normalizeAnswer, normalizeDifficulty } from "@jogos/shared";
import { TurnBanner } from "@/components/ui/TurnBanner";

export interface ForcaBoardProps {
  state: any;
  me: string | null;
  send: (action: Record<string, unknown>) => Promise<unknown>;
  players?: { userId: string; displayName: string }[];
}

const LETTERS = "ABCDEFGHIJKLMNOPQRSTUVWXYZ".split("");

// Quatro traços da forca e seis do boneco.
const PARTS = [
  "M20 180 H120",
  "M60 180 V20",
  "M60 20 H140",
  "M140 20 V45",
  "M140 45 a12 12 0 1 0 0.1 0",
  "M140 69 V112",
  "M140 80 L120 98",
  "M140 80 L160 98",
  "M140 112 L122 140",
  "M140 112 L158 140",
];
const GALLOWS_PARTS = 4;

const chipCls =
  "rounded-full border border-[color:var(--color-brass-500)]/50 bg-[color:var(--color-felt-900)]/50 px-3 py-1 text-sm";
const focusCls =
  "focus-visible:outline focus-visible:outline-2 focus-visible:outline-[color:var(--color-brass-300)] ";

function messageFor(code: string, letters: number): string {
  if (code === "NOT_YOUR_TURN") return "Aguarde a sua vez.";
  if (code === "ROUND_EXPIRED") return "O tempo desta jogada acabou.";
  if (code === "WRONG_LENGTH") return "A palavra tem " + letters + " letras.";
  if (code === "INVALID_ACTION") return "Letra inválida ou já usada.";
  if (code === "RATE_LIMITED") return "Calma, você está indo rápido demais.";
  if (code === "OFFLINE") return "Sem conexão com a sala.";
  return "Não foi possível registrar a jogada.";
}

function describeMove(move: any, name: string): string {
  if (move.kind === "hit") {
    return name + " acertou a letra " + move.letter + (move.count > 1 ? " (" + move.count + " vezes)." : ".");
  }
  if (move.kind === "miss") return name + " disse " + move.letter + ", que não tem na palavra.";
  if (move.kind === "wrongWord") return name + " arriscou " + move.word + " e errou.";
  if (move.kind === "word") return name + " acertou a palavra inteira!";
  if (move.kind === "away") return name + " está sem conexão. A vez passou, sem contar erro.";
  return "O tempo de " + name + " acabou.";
}

export function ForcaBoard({ state, me, send, players }: ForcaBoardProps) {
  const [notice, setNotice] = useState("");
  const [word, setWord] = useState("");

  const finished = state.finished === true;
  const myTurn = !finished && state.turnUserId === me;
  const errors = Number(state.errors ?? 0);
  const maxErrors = Math.max(1, Number(state.maxErrors ?? 6));
  const drawn = Math.min(PARTS.length, Math.ceil((errors * PARTS.length) / maxErrors));
  const guessed: string[] = Array.isArray(state.guessed) ? state.guessed : [];
  const masked = String(state.masked ?? "").split(" ");
  const letters: string[] = finished && state.word ? Array.from(String(state.word)) : masked;
  const revealed = normalizeAnswer(masked.join("")).toUpperCase();
  const canPlay = Array.isArray(players) && players.some((player) => player.userId === me);
  const nameOf = (userId: unknown) =>
    (players ?? []).find((player) => player.userId === userId)?.displayName ?? "Quem saiu";

  useEffect(() => {
    if (!notice) return;
    const id = window.setTimeout(() => setNotice(""), 2600);
    return () => window.clearTimeout(id);
  }, [notice]);

  useEffect(() => setWord(""), [state.roundIndex]);

  async function play(action: Record<string, unknown>): Promise<boolean> {
    const ack = (await send(action)) as { ok: boolean; error?: { code: string } } | null;
    if (!ack || ack.ok !== false) return true;
    setNotice(messageFor(ack.error?.code ?? "ERROR", masked.length));
    return false;
  }

  function guess(letter: string) {
    if (myTurn && !guessed.includes(letter)) void play({ type: "guessLetter", letter });
  }

  async function guessWord(event: FormEvent) {
    event.preventDefault();
    if (myTurn && word.trim() && (await play({ type: "guessWord", word }))) setWord("");
  }

  // Teclado físico. Guarda a função atual para não registrar o evento a cada desenho da tela.
  const guessRef = useRef(guess);
  guessRef.current = guess;
  useEffect(() => {
    if (!myTurn) return;
    const onKey = (event: KeyboardEvent) => {
      if (event.repeat || event.ctrlKey || event.metaKey || event.altKey) return;
      if ((event.target as HTMLElement | null)?.closest?.("input, textarea, select, [contenteditable]")) return;
      const letter = normalizeAnswer(event.key).toUpperCase();
      if (LETTERS.includes(letter)) guessRef.current(letter);
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [myTurn]);

  return (
    <div className="flex w-full flex-col items-center gap-4 text-[color:var(--color-paper)]">
      <TurnBanner
        name={state.turnUserId ? nameOf(state.turnUserId) : ""}
        mine={myTurn}
        finished={finished}
        finishedLabel="Rodada encerrada"
        deadlineAt={Number(state.deadlineAt ?? 0)}
        turnSeconds={Number(state.turnSeconds ?? 30)}
      />

      <div className="flex w-full flex-wrap items-center justify-center gap-2">
        <span className={chipCls}>
          Rodada {Number(state.roundIndex ?? 1)}/{Number(state.rounds ?? 3)}
        </span>
        <span className={chipCls}>
          Tema: <b className="text-[color:var(--color-rule,var(--color-brass-300))]">{String(state.theme ?? "")}</b>
        </span>
        <span className={chipCls}>{DIFFICULTY_LABELS[normalizeDifficulty(state.difficulty, "MEDIA")]}</span>
        <span className={chipCls}>
          Erros{" "}
          <b>
            {errors}/{maxErrors}
          </b>
        </span>
      </div>

      <p aria-live="polite" className="min-h-5 text-center text-sm">
        {state.lastMove ? describeMove(state.lastMove, nameOf(state.lastMove.userId)) : ""}
      </p>

      <div className="flex w-full max-w-md items-center justify-center gap-3">
        <svg viewBox="8 8 164 184" className="h-36 w-32 shrink-0 sm:h-44 sm:w-40" aria-hidden="true">
          {PARTS.map((d) => (
            <path key={d} d={d} fill="none" stroke="var(--color-paper)" strokeWidth={5} strokeLinecap="round" opacity={0.12} />
          ))}
          {PARTS.slice(0, drawn).map((d, index) => (
            <motion.path
              key={d}
              d={d}
              fill="none"
              stroke={index < GALLOWS_PARTS ? "var(--color-brass-500)" : "var(--color-paper)"}
              strokeWidth={5}
              strokeLinecap="round"
              initial={{ pathLength: 0 }}
              animate={{ pathLength: 1 }}
              transition={{ duration: 0.45, ease: "easeOut" }}
            />
          ))}
        </svg>
        {/* Ao lado da forca, a dica abre sem empurrar o teclado. */}
        {!finished && (
          <div
            role="status"
            className={
              "min-w-0 flex-1 rounded-2xl border px-3 py-2 text-center " +
              (state.hint
                ? "border-[color:var(--color-brass-500)]/60 bg-[color:var(--color-brass-500)]/15"
                : "border-dashed border-[color:var(--color-brass-500)]/40")
            }
          >
            {state.hint ? (
              <>
                <p className="text-sm sm:text-base">
                  <b>Dica:</b> {state.hint}
                </p>
                <p className="mt-1 text-xs opacity-80">Agora, resolver a palavra vale 25 pontos.</p>
              </>
            ) : (
              <p className="text-xs opacity-80">
                A dica abre com {Number(state.hintAt ?? 3)} erros. Antes dela, resolver a palavra vale 50 pontos; depois, 25.
              </p>
            )}
          </div>
        )}
      </div>

      <div className="w-full [container-type:inline-size]">
        <p className="sr-only">
          Palavra de {letters.length} letras: {letters.map((letter) => (letter === "_" ? "vazio" : letter)).join(", ")}
        </p>
        <div aria-hidden="true" className="flex justify-center gap-1 font-display font-bold">
          {letters.map((letter, index) => (
            <motion.span
              key={index + "-" + letter}
              initial={letter !== "_" ? { opacity: 0, y: -8 } : false}
              animate={{ opacity: 1, y: 0 }}
              transition={{ duration: 0.25 }}
              style={{
                width: "min(2.5rem, calc((100cqw - " + (letters.length - 1) * 4 + "px) / " + letters.length + "))",
                fontSize: "min(1.875rem, calc(85cqw / " + letters.length + "))",
              }}
              className={
                "border-b-2 border-[color:var(--color-brass-500)]/60 text-center " +
                (finished && masked[index] === "_" ? "text-[color:var(--color-brass-300)]" : "")
              }
            >
              {letter === "_" ? "\u00A0" : letter}
            </motion.span>
          ))}
        </div>
      </div>

      {finished && (
        <div
          role="status"
          className="w-full max-w-md rounded-2xl border border-[color:var(--color-brass-500)]/60 bg-[color:var(--color-brass-500)]/15 px-4 py-4 text-center"
        >
          <p>
            A palavra era <b className="font-display text-xl text-[color:var(--color-rule,var(--color-brass-300))]">{state.word}</b>
          </p>
          <p className="mt-2 text-lg leading-snug">{state.hint}</p>
          <p className="mt-2 text-sm opacity-80">
            {state.solverId
              ? nameOf(state.solverId) +
                " resolveu a palavra" +
                (errors === 0 ? " sem nenhum erro" : "") +
                (state.bonus ? " e ganha mais " + state.bonus + " pontos." : ".")
              : "Ninguém descobriu desta vez."}
          </p>
        </div>
      )}

      {/* No fim da rodada, a explicação ocupa o lugar do teclado. */}
      <div className={(finished ? "hidden" : "grid") + " w-full max-w-md grid-cols-7 gap-1.5 sm:grid-cols-9"}>
        {LETTERS.map((letter) => {
          const used = guessed.includes(letter);
          const hit = used && revealed.includes(letter);
          const disabled = !myTurn || used;
          return (
            <motion.button
              key={letter}
              type="button"
              whileTap={!disabled ? { scale: 0.92 } : undefined}
              disabled={disabled}
              onClick={() => guess(letter)}
              aria-label={"Letra " + letter + (hit ? ", tem na palavra" : used ? ", não tem na palavra" : "")}
              className={
                "min-h-10 rounded-lg text-base font-bold transition " +
                focusCls +
                (hit
                  ? "bg-[color:var(--color-brass-500)] text-[color:var(--color-on-brass,var(--color-ink))]"
                  : used
                    ? "bg-[color:var(--color-felt-900)] line-through opacity-40"
                    : "bg-[color:var(--color-felt-700)] hover:bg-[color:var(--color-felt-500)]" +
                      (disabled ? " opacity-70" : "")) +
                (disabled ? " cursor-not-allowed" : "")
              }
            >
              {letter}
            </motion.button>
          );
        })}
      </div>

      {canPlay && !finished && (
        <form onSubmit={guessWord} className="flex w-full max-w-md flex-wrap items-center gap-2">
          <input
            value={word}
            onChange={(event) => setWord(event.target.value)}
            maxLength={30}
            autoComplete="off"
            spellCheck={false}
            aria-label={"Arriscar a palavra inteira, de " + masked.length + " letras"}
            placeholder={"Palavra de " + masked.length + " letras"}
            className="input-wood min-w-0 flex-1"
          />
          <button
            type="submit"
            disabled={!myTurn || word.trim().length === 0}
            className={
              "min-h-10 rounded-xl bg-[color:var(--color-brass-500)] px-4 font-bold text-[color:var(--color-on-brass,var(--color-ink))] disabled:cursor-not-allowed disabled:opacity-50 " +
              focusCls
            }
          >
            Arriscar
          </button>
          {/* O aviso fica junto do campo: acima da forca, ele sai da tela de quem está digitando. */}
          {notice ? (
            <p role="alert" className="min-h-5 w-full text-sm font-bold text-[color:var(--color-rule,var(--color-brass-300))]">
              {notice}
            </p>
          ) : (
            <p className="min-h-5 w-full text-xs opacity-75">Errar a palavra conta um erro e passa a vez.</p>
          )}
        </form>
      )}
    </div>
  );
}

export default ForcaBoard;
