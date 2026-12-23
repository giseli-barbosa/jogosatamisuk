// apps/web/src/features/games/memoria/MemoriaBoard.tsx
"use client";

import { useEffect, useState } from "react";
import { motion } from "framer-motion";
import { CountdownRing } from "@/components/ui/CountdownRing";

export interface MemoriaBoardProps {
  state: any;
  me: string | null;
  send: (action: Record<string, unknown>) => Promise<unknown>;
  players?: { userId: string; displayName: string }[];
}

const FACES = [
  "\u{1F436}",
  "\u{1F431}",
  "\u{1F98A}",
  "\u{1F43B}",
  "\u{1F43C}",
  "\u{1F428}",
  "\u{1F981}",
  "\u{1F438}",
  "\u{1F435}",
  "\u{1F984}",
  "\u{1F41D}",
  "\u{1F98B}",
  "\u{1F422}",
  "\u{1F419}",
  "\u{1F980}",
  "\u{1F42C}",
  "\u{1F989}",
  "\u{1F99C}",
  "\u{1F41E}",
  "\u{1F335}",
  "\u{1F344}",
  "\u{1F319}",
  "\u{2B50}",
  "\u{1F340}",
];

function gridClassFor(count: number): string {
  if (count <= 24) return "grid-cols-4 sm:grid-cols-6";
  if (count <= 40) return "grid-cols-5 sm:grid-cols-8";
  return "grid-cols-6 sm:grid-cols-8";
}

export function MemoriaBoard({ state, me, send, players }: MemoriaBoardProps) {
  const [remaining, setRemaining] = useState(0);

  const cards = Array.isArray(state.cards) ? state.cards : [];
  const flipped = Array.isArray(state.flipped) ? state.flipped : [];
  const finished = state.finished === true;
  const myTurn = !finished && state.turnUserId === me;
  const busy = flipped.length >= 2;
  const turnName =
    Array.isArray(players) && players.find((p) => p.userId === state.turnUserId)
      ? String(players.find((p) => p.userId === state.turnUserId)?.displayName ?? "")
      : "";

  useEffect(() => {
    const deadline = Number(state.deadlineAt ?? 0);
    const tick = () => {
      setRemaining(Math.max(0, Math.ceil((deadline - Date.now()) / 1000)));
    };
    tick();
    const id = window.setInterval(tick, 250);
    return () => window.clearInterval(id);
  }, [state.deadlineAt]);

  async function flip(cardId: number) {
    if (!myTurn || busy || finished) return;
    await send({ type: "flipCard", cardId });
  }

  return (
    <div className="flex w-full flex-col gap-4">
      <div className="flex w-full flex-wrap items-center justify-between gap-3">
        <p className="text-sm font-semibold text-[color:var(--color-paper)]">
          Pares {Number(state.pairsFound ?? 0)}/{Number(state.pairsTotal ?? 0)}
        </p>
        <div className="flex items-center gap-2">
          <CountdownRing secs={remaining} total={Number(state.turnSeconds ?? 30)} size={38} />
          <p className="text-sm text-[color:var(--color-paper)]">
            {finished ? "Concluído" : myTurn ? "Sua vez" : turnName ? "Vez de " + turnName : "Aguardando"}
          </p>
        </div>
      </div>

      <div className={"grid w-full gap-2 " + gridClassFor(cards.length)}>
        {cards.map((card: any) => {
          const id = Number(card.id);
          const up = card.face !== null && card.face !== undefined;
          const found = card.found === true;
          const disabled = !myTurn || busy || found || finished;
          const faceIndex = up ? Number(card.face) % FACES.length : 0;
          return (
            <button
              key={id}
              type="button"
              disabled={disabled}
              onClick={() => flip(id)}
              aria-label={"Carta " + (id + 1)}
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
                    "absolute inset-0 grid place-items-center rounded-xl text-2xl [backface-visibility:hidden] [transform:rotateY(180deg)] " +
                    (found ? "bg-[color:var(--color-ivory-100)] ring-2 ring-[color:var(--color-glow)]" : "bg-[color:var(--color-ivory-50)]")
                  }
                >
                  {up ? FACES[faceIndex] : ""}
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