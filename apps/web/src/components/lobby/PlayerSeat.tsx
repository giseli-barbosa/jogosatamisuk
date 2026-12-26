// apps/web/src/components/lobby/PlayerSeat.tsx
"use client";

import { useEffect, useState } from "react";
import type { PlayerSeat as Seat } from "@jogos/shared";
import { serverNow } from "@/lib/clock";

export interface PlayerSeatCardProps {
  seat: Seat;
  isHost: boolean;
  isMe: boolean;
  isTurn?: boolean;
  playing?: boolean;
  deadlineAt?: number;
  turnSeconds?: number;
  liveScore?: number;
  canKick?: boolean;
  onKick?: (userId: string) => void;
}

const RING_RADIUS = 26;
const RING_LENGTH = 2 * Math.PI * RING_RADIUS;

export function PlayerSeatCard({
  seat,
  isHost,
  isMe,
  isTurn = false,
  playing = false,
  deadlineAt,
  turnSeconds,
  liveScore,
  canKick = false,
  onKick,
}: PlayerSeatCardProps) {
  const [remaining, setRemaining] = useState<number | null>(null);

  useEffect(() => {
    if (!isTurn || !deadlineAt) {
      setRemaining(null);
      return;
    }
    const tick = () => {
      setRemaining(Math.max(0, Math.ceil((deadlineAt - serverNow()) / 1000)));
    };
    tick();
    const id = window.setInterval(tick, 250);
    return () => window.clearInterval(id);
  }, [isTurn, deadlineAt]);

  const total = turnSeconds && turnSeconds > 0 ? turnSeconds : 30;
  const fraction = remaining === null ? 0 : Math.max(0, Math.min(1, remaining / total));
  const initial = seat.displayName.trim().charAt(0).toUpperCase() || "?";
  const score = typeof liveScore === "number" ? liveScore : seat.score;
  const status = !seat.connected ? "Reconectando" : isHost ? "Anfitrião" : "Online";
  const urgent = remaining !== null && remaining <= 5;

  return (
    <article
      aria-label={"Jogador " + seat.displayName}
      className={
        "card-wood relative flex items-center gap-3 p-3 transition " +
        (seat.connected ? "" : "opacity-60 ") +
        (isTurn ? "ring-2 ring-[color:var(--color-glow)]" : "")
      }
      style={{ color: "var(--color-ink)" }}
    >
      <div className="relative shrink-0">
        <span
          aria-hidden="true"
          className="grid size-12 place-items-center rounded-full border-2 border-[color:var(--color-brass-500)]/60 bg-[color:var(--color-felt-700)] font-display text-lg font-bold text-[color:var(--color-paper)]"
        >
          {initial}
        </span>
        {isTurn && (
          <svg viewBox="0 0 60 60" className="pointer-events-none absolute -inset-1.5" aria-hidden="true">
            <circle cx="30" cy="30" r={RING_RADIUS} fill="none" stroke="var(--color-ivory-100)" strokeWidth="3" />
            <circle
              cx="30"
              cy="30"
              r={RING_RADIUS}
              fill="none"
              stroke={urgent ? "var(--color-brass-500)" : "var(--color-glow)"}
              strokeWidth="3"
              strokeLinecap="round"
              strokeDasharray={RING_LENGTH}
              strokeDashoffset={RING_LENGTH * (1 - fraction)}
              transform="rotate(-90 30 30)"
              style={{ transition: "stroke-dashoffset 0.25s linear" }}
            />
          </svg>
        )}
        {isHost && (
          <span className="absolute -right-1.5 -top-2 text-sm" title="Anfitrião" aria-hidden="true">
            👑
          </span>
        )}
        <span
          aria-hidden="true"
          className={
            "absolute -bottom-0.5 -right-0.5 size-3 rounded-full border-2 border-[color:var(--color-ivory-50)] " +
            (seat.connected ? "bg-[color:var(--color-felt-500)]" : "bg-[color:var(--color-brass-500)]")
          }
        />
      </div>

      <div className="min-w-0 flex-1">
        <p className="truncate text-sm font-bold">
          {seat.displayName}
          {isMe && <span className="ml-1 text-xs font-semibold opacity-70">(você)</span>}
        </p>
        <p className="text-[11px] opacity-70">{status}</p>
        <div className="mt-1 flex flex-wrap items-center gap-1.5">
          {!playing && (
            <span
              className={
                "rounded-full px-2 py-0.5 text-[10px] font-bold " +
                (seat.ready
                  ? "bg-[color:var(--color-felt-500)] text-[color:var(--color-paper)]"
                  : "bg-[color:var(--color-ivory-100)]")
              }
            >
              {seat.ready ? "Pronto" : "Aguardando"}
            </span>
          )}
          {isTurn && (
            <span className="rounded-full bg-[color:var(--color-brass-500)]/25 px-2 py-0.5 text-[10px] font-bold">
              {remaining === null ? "Jogando" : "Jogando · " + remaining + "s"}
            </span>
          )}
        </div>
      </div>

      <div className="shrink-0 text-right">
        <p className="font-display text-lg font-bold text-[color:var(--color-brass-500)]">{score}</p>
        <p className="text-[10px] opacity-70">pontos</p>
      </div>

      {canKick && !isMe && onKick && (
        <button
          type="button"
          onClick={() => onKick(seat.userId)}
          aria-label={"Expulsar " + seat.displayName}
          title="Expulsar jogador"
          className="absolute right-1.5 top-1.5 rounded-full px-1.5 text-xs font-bold opacity-60 transition hover:opacity-100 focus-visible:outline focus-visible:outline-2 focus-visible:outline-[color:var(--color-brass-500)]"
        >
          ✕
        </button>
      )}
    </article>
  );
}

export default PlayerSeatCard;