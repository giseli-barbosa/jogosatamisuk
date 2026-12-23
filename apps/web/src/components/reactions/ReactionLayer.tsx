// apps/web/src/components/reactions/ReactionLayer.tsx
"use client";

import { AnimatePresence, motion, useReducedMotion } from "framer-motion";
import type { ReactionId } from "@jogos/shared";
import { REACTION_GLYPHS } from "@/components/lobby/ReactionBar";

export interface FloatingReaction {
  key: number;
  reactionId: ReactionId;
  displayName: string;
  x: number;
}

export interface ReactionLayerProps {
  items: FloatingReaction[];
  maxItems?: number;
}

const FALLBACK_GLYPH = "\u{2726}";

function clamp(value: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, value));
}

export default function ReactionLayer({ items, maxItems = 30 }: ReactionLayerProps) {
  const reducedMotion = useReducedMotion();
  const visible = items.slice(-Math.max(1, maxItems));

  return (
    <div aria-hidden="true" className="pointer-events-none fixed inset-0 z-[60] overflow-hidden">
      <AnimatePresence>
        {visible.map((item) => {
          const glyph = REACTION_GLYPHS[item.reactionId] ?? FALLBACK_GLYPH;
          const name = item.displayName && item.displayName.trim().length > 0 ? item.displayName : "Alguém";
          const left = clamp(Number.isFinite(item.x) ? item.x : 50, 4, 92);
          const direction = item.key % 2 === 0 ? 1 : -1;
          const drift = direction * (10 + (item.key % 5) * 6);
          const duration = reducedMotion ? 0.9 : 2.4 + (item.key % 3) * 0.2;

          return (
            <motion.div
              key={item.key}
              initial={reducedMotion ? { opacity: 0 } : { opacity: 0, y: 36, scale: 0.55, x: 0 }}
              animate={
                reducedMotion
                  ? { opacity: [0, 1, 1, 0] }
                  : { opacity: [0, 1, 1, 0], y: -280, scale: [0.55, 1.15, 1.05, 0.95], x: drift }
              }
              exit={{ opacity: 0 }}
              transition={{ duration, ease: "easeOut", times: [0, 0.12, 0.78, 1] }}
              style={{ left: left + "%", bottom: "13%" }}
              className="absolute flex flex-col items-center gap-1"
            >
              <span className="text-4xl drop-shadow-[0_2px_6px_rgba(0,0,0,0.45)]">{glyph}</span>
              <span className="max-w-32 truncate rounded-full bg-[color:var(--color-felt-900)]/75 px-2 py-0.5 text-[11px] font-semibold text-[color:var(--color-paper)]">
                {name}
              </span>
            </motion.div>
          );
        })}
      </AnimatePresence>
    </div>
  );
}