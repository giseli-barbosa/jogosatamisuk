"use client";

import { useEffect, useState } from "react";

const DEFAULT_CLASS =
  "rounded-xl border border-wood-700/40 px-3 py-2 text-xs font-semibold text-felt-700 transition hover:bg-ivory-100 disabled:opacity-50";

/** Pede um segundo clique antes de agir; volta ao normal depois de alguns segundos. */
export default function ConfirmButton({ label, confirmLabel, onConfirm, disabled }: {
  label: string;
  confirmLabel: string;
  onConfirm: () => void;
  disabled?: boolean;
}) {
  const [armed, setArmed] = useState(false);

  useEffect(() => {
    if (!armed) return;
    const timer = window.setTimeout(() => setArmed(false), 5000);
    return () => window.clearTimeout(timer);
  }, [armed]);

  return (
    <button
      type="button"
      disabled={disabled}
      className={DEFAULT_CLASS + (armed ? " border-brass-500 bg-brass-500/20" : "")}
      onClick={() => {
        setArmed(!armed);
        if (armed) onConfirm();
      }}
    >
      {armed ? confirmLabel : label}
    </button>
  );
}
