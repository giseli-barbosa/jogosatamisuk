// apps/web/src/components/ui/TurnBanner.tsx
"use client";

import { useEffect, useState } from "react";
import { CountdownRing } from "@/components/ui/CountdownRing";
import { serverNow } from "@/lib/clock";

export interface TurnBannerProps {
  /** Nome de quem joga agora. */
  name: string;
  mine: boolean;
  finished: boolean;
  finishedLabel: string;
  deadlineAt: number;
  turnSeconds: number;
}

/** Faixa que destaca de quem é a vez, com o tempo que resta. */
export function TurnBanner({ name, mine, finished, finishedLabel, deadlineAt, turnSeconds }: TurnBannerProps) {
  const [secs, setSecs] = useState(0);

  useEffect(() => {
    if (finished) return;
    const tick = () => setSecs(Math.max(0, Math.ceil((deadlineAt - serverNow()) / 1000)));
    tick();
    const id = window.setInterval(tick, 250);
    return () => window.clearInterval(id);
  }, [deadlineAt, finished]);

  const active = !finished && name.length > 0;

  return (
    <div
      className={
        "flex w-full items-center justify-center gap-2 rounded-2xl border-2 bg-[color:var(--color-felt-900)]/70 px-3 py-2 sm:gap-3 text-[color:var(--color-paper)] transition " +
        (active && mine
          ? "border-[color:var(--color-brass-500)] shadow-[0_0_18px_var(--color-brass-500)]"
          : "border-[color:var(--color-brass-500)]/30")
      }
    >
      {active && (
        <span aria-hidden="true" className="relative flex size-3 shrink-0">
          <span className="absolute inline-flex size-full animate-ping rounded-full bg-[color:var(--color-brass-500)] opacity-75" />
          <span className="relative inline-flex size-3 rounded-full bg-[color:var(--color-brass-500)]" />
        </span>
      )}
      <p aria-live="polite" className="min-w-0 break-words text-center">
        {finished ? (
          <b>{finishedLabel}</b>
        ) : !active ? (
          "Aguardando"
        ) : mine ? (
          <b className="inline-block rounded-lg bg-[color:var(--color-brass-500)] px-2.5 py-0.5 font-display text-lg font-black leading-tight text-[color:var(--color-on-brass,var(--color-ink))] sm:text-xl">
            Sua vez, {name}!
          </b>
        ) : (
          <>
            Vez de{" "}
            <b className="font-display text-lg font-black text-[color:var(--color-rule,var(--color-brass-300))] sm:text-xl underline decoration-2 underline-offset-4">
              {name}
            </b>
          </>
        )}
      </p>
      {!finished && <CountdownRing secs={secs} total={turnSeconds} size={40} />}
    </div>
  );
}

export default TurnBanner;
