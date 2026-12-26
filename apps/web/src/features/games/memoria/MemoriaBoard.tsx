// apps/web/src/features/games/memoria/MemoriaBoard.tsx
"use client";

import { motion } from "framer-motion";
import { DIFFICULTY_LABELS, normalizeDifficulty } from "@jogos/shared";
import { TurnBanner } from "@/components/ui/TurnBanner";
import { CardFace, faceLabel } from "./CardFace";

export interface MemoriaBoardProps {
  state: any;
  me: string | null;
  send: (action: Record<string, unknown>) => Promise<unknown>;
  players?: { userId: string; displayName: string }[];
}

export function MemoriaBoard({ state, me, send, players }: MemoriaBoardProps) {
  const cards = Array.isArray(state.cards) ? state.cards : [];
  const flipped = Array.isArray(state.flipped) ? state.flipped : [];
  const finished = state.finished === true;
  const myTurn = !finished && state.turnUserId === me;
  const busy = flipped.length >= 2;
  const turnName = (players ?? []).find((player) => player.userId === state.turnUserId)?.displayName ?? "";

  async function flip(cardId: number) {
    if (!myTurn || busy || finished) return;
    await send({ type: "flipCard", cardId });
  }

  return (
    <div className="flex w-full flex-col gap-4">
      <TurnBanner
        name={turnName}
        mine={myTurn}
        finished={finished}
        finishedLabel={state.pairsFound === state.pairsTotal ? "Todos os pares encontrados" : "Rodada encerrada"}
        deadlineAt={Number(state.deadlineAt ?? 0)}
        turnSeconds={Number(state.turnSeconds ?? 30)}
      />
      <p className="text-center text-sm text-[color:var(--color-paper)]">
        Pares{" "}
        <b>
          {Number(state.pairsFound ?? 0)}/{Number(state.pairsTotal ?? 0)}
        </b>{" "}
        · {DIFFICULTY_LABELS[normalizeDifficulty(state.difficulty, "FACIL")]}
      </p>

      <div className={"grid w-full grid-cols-4 gap-1.5 sm:gap-2 " + (cards.length <= 24 ? "sm:grid-cols-6" : "sm:grid-cols-8")}>
        {cards.map((card: any) => {
          const id = Number(card.id);
          const up = card.face !== null && card.face !== undefined;
          const found = card.found === true;
          const disabled = !myTurn || busy || found || finished;
          const face = up ? String(card.face) : "";
          return (
            <button
              key={id}
              type="button"
              disabled={disabled}
              onClick={() => flip(id)}
              aria-label={"Carta " + (id + 1) + (up ? ": " + faceLabel(face) + (found ? ", par encontrado" : "") : ", fechada")}
              className="aspect-square [perspective:600px] disabled:cursor-default"
            >
              <motion.div
                animate={{ rotateY: up ? 180 : 0 }}
                transition={{ duration: 0.35 }}
                className="relative size-full [transform-style:preserve-3d]"
              >
                <span className="absolute inset-0 grid place-items-center rounded-xl border border-[color:var(--color-brass-500)]/50 bg-[color:var(--color-card-a)] text-[color:var(--color-brass-300)] [backface-visibility:hidden]">
                  ✦
                </span>
                <span
                  className={
                    "absolute inset-0 grid place-items-center overflow-hidden rounded-xl [backface-visibility:hidden] [transform:rotateY(180deg)] " +
                    (found ? "bg-[color:var(--color-ivory-100)] ring-2 ring-[color:var(--color-glow)]" : "bg-[color:var(--color-ivory-50)]")
                  }
                >
                  {up && <CardFace face={face} />}
                </span>
              </motion.div>
            </button>
          );
        })}
      </div>
    </div>
  );
}

export default MemoriaBoard;