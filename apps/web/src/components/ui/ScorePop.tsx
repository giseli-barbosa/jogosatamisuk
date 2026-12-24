// apps/web/src/components/ui/ScorePop.tsx
"use client";

import { motion } from "framer-motion";

export interface ScorePopProps {
  value: number;
  label?: string;
  className?: string;
}

export function ScorePop({ value, label, className }: ScorePopProps) {
  const extra = className ? " " + className : "";
  return (
    <motion.span
      key={value}
      initial={{ scale: 1.55, opacity: 0.5 }}
      animate={{ scale: 1, opacity: 1 }}
      transition={{ type: "spring", stiffness: 400, damping: 20 }}
      className={"inline-block font-bold text-[color:var(--color-brass-500)]" + extra}
      aria-live="polite"
    >
      {label ?? String(value)}
    </motion.span>
  );
}

export default ScorePop;