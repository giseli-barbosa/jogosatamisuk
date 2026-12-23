// apps/web/src/features/games/forca/ForcaBoard.tsx
"use client";

import { useEffect, useState } from "react";
import { motion } from "framer-motion";
import { CountdownRing } from "@/components/ui/CountdownRing";

export interface ForcaBoardProps {
  state: any;
  me: string | null;
  send: (action: Record<string, unknown>) => Promise<unknown>;
  players?: { userId: string; displayName: string }[];
}

const LETTERS = "ABCDEFGHIJKLMNOPQRSTUVWXYZ".split("");

const PARTS = [
  "M20 180 H120",
  "M60 180 V20",
  "M60 20 H140",
  "M140 20 V45",
  "M140 45 a12 12 0 1 0 0.1 0",
  "M140 57 V100 M140 70 L120 88 M140 70 L160 88 M140 100 L122 126 M140 100 L158 126",
];

function messageFor(code: string): string {
  if (code === "NOT_YOUR_TURN") return "Aguarde a sua vez.";
  if (code === "ROUND_EXPIRED") return "O tempo desta jogada acabou.";
  if (code === "INVALID_ACTION") return "Letra inválida ou já usada.";
  if (code === "RATE_LIMITED") return "Calma, você está indo rápido demais.";
  if (code === "OFFLINE") return "Sem conexão com a sala.";
  return "Não foi possível registrar a jogada.";
}

export function ForcaBoard({ state, me, send, players }: ForcaBoardProps) {
  const [remaining, setRemaining] = useState(0);
  const [notice, setNotice] = useState("");

  useEffect(() => {
    const deadline = Number(state.deadlineAt ?? 0);
    const tick = () => {
      setRemaining(Math.max(0, Math.ceil((deadline - Date.now()) / 1000)));
    };
    tick();
    const id = window.setInterval(tick, 250);
    return () => window.clearInterval(id);
  }, [state.deadlineAt]);

  useEffect(() => {
    if (!notice) return;
    const id = window.setTimeout(() => setNotice(""), 2600);
    return () => window.clearTimeout(id);
  }, [notice]);

  const finished = state.finished === true;
  const myTurn = !finished && state.turnUserId === me;
  const errors = Math.min(Number(state.errors ?? 0), PARTS.length);
  const guessed = Array.isArray(state.guessed) ? state.guessed : [];
  const masked = String(state.masked ?? "").split(" ");
  const turnName =
    Array.isArray(players) && players.find((p) => p.userId === state.turnUserId)
      ? String(players.find((p) => p.userId === state.turnUserId)?.displayName ?? "")
      : "";

  async function guess(letter: string) {
    if (!myTurn) return;
    const ack = (await send({ type: "guessLetter", letter })) as {
      ok: boolean;
      error?: { code: string };
    } | null;
    if (ack && ack.ok === false) {
      setNotice(messageFor(ack.error ? ack.error.code : "ERROR"));
    }
  }

  return (
    <div className="flex w-full flex-col items-center gap-4">
      <div className="flex w-full flex-wrap items-center justify-between gap-3">
        <p className="text-sm font-semibold text-[color:var(--color-paper)]">
          Rodada {Number(state.roundIndex ?? 1)}/{Number(state.rounds ?? 3)}
        </p>
        <div className="flex items-center gap-2">
          <CountdownRing secs={remaining} total={Number(state.turnSeconds ?? 30)} size={38} />
          <p className="text-sm text-[color:var(--color-paper)]">
            {finished
              ? "Rodada encerrada"
              : myTurn
                ? "Sua vez"
                : turnName
                  ? "Vez de " + turnName
                  : "Aguardando"}
          </p>
        </div>
        <p className="text-sm font-semibold text-[color:var(--color-paper)]">
          Erros {errors}/{Number(state.maxErrors ?? 6)}
        </p>
      </div>

      {notice.length > 0 && (
        <p role="alert" className="rounded-lg bg-[color:var(--color-brass-500)]/15 px-3 py-1.5 text-xs text-[color:var(--color-paper)]">
          {notice}
        </p>
      )}

      <svg viewBox="0 0 200 200" className="h-40 w-40 sm:h-44 sm:w-44" aria-hidden="true">
        {PARTS.slice(0, errors).map((d, index) => (
          <motion.path
            key={index}
            d={d}
            fill="none"
            stroke="var(--color-wood-700)"
            strokeWidth={5}
            strokeLinecap="round"
            initial={{ pathLength: 0 }}
            animate={{ pathLength: 1 }}
            transition={{ duration: 0.45, ease: "easeOut" }}
          />
        ))}
      </svg>

      <div className="flex justify-center gap-2 font-display text-3xl font-bold text-[color:var(--color-paper)]">
        {masked.map((letter, index) => (
          <motion.span
            key={index + "-" + letter}
            initial={letter !== "_" ? { opacity: 0, y: -8 } : false}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.25 }}
            className="border-b-2 border-[color:var(--color-brass-500)]/60 px-1"
          >
            {letter === "_" ? "\u00A0" : letter}
          </motion.span>
        ))}
      </div>

      <div className="grid w-full max-w-md grid-cols-7 gap-1.5 sm:grid-cols-9">
        {LETTERS.map((letter) => {
          const used = guessed.includes(letter);
          const disabled = !myTurn || used || finished;
          return (
            <motion.button
              key={letter}
              type="button"
              whileTap={!disabled ? { scale: 0.92 } : undefined}
              disabled={disabled}
              onClick={() => guess(letter)}
              aria-label={"Chutar letra " + letter}
              className={
                "rounded-lg py-2 text-sm font-bold transition focus-visible:outline focus-visible:outline-2 focus-visible:outline-[color:var(--color-brass-300)] " +
                (used
                  ? "bg-[color:var(--color-felt-900)] text-[color:var(--color-paper)] opacity-40 line-through"
                  : "bg-[color:var(--color-felt-700)] text-[color:var(--color-paper)] hover:bg-[color:var(--color-felt-500)]") +
                (disabled ? " cursor-not-allowed" : "")
              }
            >
              {letter}
            </motion.button>
          );
        })}
      </div>
    </div>
  );
}

export default ForcaBoard;