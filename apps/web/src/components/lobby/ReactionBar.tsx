// apps/web/src/components/lobby/ReactionBar.tsx
"use client";

import { useEffect, useRef, useState } from "react";
import { motion } from "framer-motion";
import { REACTION_IDS, type ReactionId } from "@jogos/shared";

export const REACTION_COOLDOWN_MS = 800;

export const REACTION_GLYPHS: Record<ReactionId, string> = {
  clap: "\u{1F44F}",
  laugh: "\u{1F602}",
  fire: "\u{1F525}",
  heart: "\u{2764}\u{FE0F}",
  shock: "\u{1F631}",
  gg: "\u{1F91D}",
  think: "\u{1F914}",
  boo: "\u{1F44E}",
};

export const REACTION_LABELS: Record<ReactionId, string> = {
  clap: "Palmas",
  laugh: "Risada",
  fire: "Fogo",
  heart: "Coração",
  shock: "Choque",
  gg: "GG",
  think: "Pensando",
  boo: "Vaia",
};

export interface ReactionBarProps {
  onSend: (reactionId: ReactionId) => void;
  disabled?: boolean;
  showHint?: boolean;
  className?: string;
}

export default function ReactionBar({ onSend, disabled = false, showHint = false, className }: ReactionBarProps) {
  const [cooling, setCooling] = useState(false);
  const [cooldownKey, setCooldownKey] = useState(0);
  const timerRef = useRef<number | null>(null);

  useEffect(() => {
    return () => {
      if (timerRef.current !== null) window.clearTimeout(timerRef.current);
    };
  }, []);

  function handleSend(reactionId: ReactionId) {
    if (disabled || cooling) return;
    onSend(reactionId);
    setCooling(true);
    setCooldownKey((value) => value + 1);
    if (timerRef.current !== null) window.clearTimeout(timerRef.current);
    timerRef.current = window.setTimeout(() => {
      setCooling(false);
      timerRef.current = null;
    }, REACTION_COOLDOWN_MS);
  }

  const rootClass =
    "pointer-events-auto flex flex-col items-center gap-1 " + (className ?? "");

  return (
    <div className={rootClass}>
      <div
        role="toolbar"
        aria-label="Reações ao vivo"
        className="flex items-center gap-0.5 rounded-full border border-[color:var(--color-brass-500)]/35 bg-[color:var(--color-felt-900)]/85 px-2.5 py-1.5 shadow-lg backdrop-blur-md"
      >
        {REACTION_IDS.map((reactionId) => {
          const blocked = disabled || cooling;
          return (
            <motion.button
              key={reactionId}
              type="button"
              whileTap={blocked ? undefined : { scale: 0.88 }}
              whileHover={blocked ? undefined : { scale: 1.22, y: -3 }}
              transition={{ type: "spring", stiffness: 420, damping: 22 }}
              disabled={blocked}
              onClick={() => handleSend(reactionId)}
              aria-label={"Reagir: " + REACTION_LABELS[reactionId]}
              title={REACTION_LABELS[reactionId]}
              className={
                "grid size-9 place-items-center rounded-full text-2xl leading-none transition focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[color:var(--color-brass-300)] " +
                (blocked ? "cursor-not-allowed opacity-45" : "hover:bg-[color:var(--color-felt-700)]")
              }
            >
              <span aria-hidden="true">{REACTION_GLYPHS[reactionId]}</span>
            </motion.button>
          );
        })}
      </div>

      <div className="h-1 w-40 overflow-hidden rounded-full bg-[color:var(--color-felt-700)]/60" aria-hidden="true">
        {cooling && (
          <motion.div
            key={cooldownKey}
            initial={{ scaleX: 1 }}
            animate={{ scaleX: 0 }}
            transition={{ duration: REACTION_COOLDOWN_MS / 1000, ease: "linear" }}
            style={{ originX: 0 }}
            className="h-full w-full rounded-full bg-[color:var(--color-brass-500)]"
          />
        )}
      </div>

      {showHint && (
        <p className="text-[10px] text-[color:var(--color-paper)] opacity-70">
          Uma reação a cada 0,8s · espectadores também podem reagir
        </p>
      )}
    </div>
  );
}