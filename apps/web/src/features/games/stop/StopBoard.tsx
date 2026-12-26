// apps/web/src/features/games/stop/StopBoard.tsx
"use client";

import { useEffect, useRef, useState } from "react";
import { motion } from "framer-motion";
import { STOP_IDLE_SECONDS } from "@jogos/shared";
import { CountdownRing } from "@/components/ui/CountdownRing";
import { serverNow } from "@/lib/clock";
import { StopReview } from "./StopReview";

export interface StopBoardProps {
  state: any;
  me: string | null;
  send: (action: Record<string, unknown>) => Promise<unknown>;
  players?: { userId: string; displayName: string }[];
}

function messageFor(code: string): string {
  if (code === "ROUND_EXPIRED") return "O tempo acabou.";
  if (code === "TOO_FEW_ANSWERS") return "Preencha mais respostas antes de dizer STOP.";
  if (code === "TOO_LATE") return "Não dá mais tempo de votar nesta rodada.";
  if (code === "INVALID_ACTION") return "Ação inválida neste momento.";
  if (code === "NOT_SEATED") return "Espectadores não preenchem respostas.";
  if (code === "RATE_LIMITED") return "Calma, você está indo rápido demais.";
  if (code === "OFFLINE") return "Sem conexão com a sala.";
  return "Não foi possível registrar a ação.";
}

export function StopBoard({ state, me, send, players }: StopBoardProps) {
  const [draft, setDraft] = useState<Record<string, string>>({});
  const [notice, setNotice] = useState("");
  const [remaining, setRemaining] = useState(0);
  const draftTimer = useRef<number | null>(null);

  const phase = state.phase === "REVIEW" ? "REVIEW" : "ANSWERING";
  const categories = Array.isArray(state.categories) ? state.categories : [];
  const submitted = Array.isArray(state.submitted) ? state.submitted : [];
  const locked = Array.isArray(state.locked) ? state.locked : [];
  const finished = state.finished === true;
  const canPlay = Array.isArray(players) && me !== null && players.some((p) => p.userId === me);
  const lockedMe = me !== null && locked.includes(me);
  const submittedMe = me !== null && submitted.includes(me);
  const filled = categories.filter((category: string) => (draft[category] ?? "").trim().length > 0).length;
  const missing = state.stopReleased === true ? 0 : Math.max(0, Number(state.minAnswers ?? 0) - filled);
  const canStop = canPlay && !finished && missing === 0;
  const deadline = phase === "ANSWERING" ? Number(state.deadlineAt ?? 0) : Number(state.reviewDeadlineAt ?? 0);

  useEffect(() => {
    const tick = () => {
      setRemaining(Math.max(0, Math.ceil((deadline - serverNow()) / 1000)));
    };
    tick();
    const id = window.setInterval(tick, 250);
    return () => window.clearInterval(id);
  }, [deadline]);

  useEffect(() => {
    if (phase === "ANSWERING") {
      setDraft(Object.assign({}, state.myAnswers ?? {}));
    }
  }, [state.roundIndex, phase]);

  useEffect(() => {
    if (phase !== "ANSWERING" || !canPlay || lockedMe || finished) return;
    if (draftTimer.current !== null) window.clearTimeout(draftTimer.current);
    draftTimer.current = window.setTimeout(() => {
      void send({ type: "submitAnswers", answers: draft });
    }, 700);
    return () => {
      if (draftTimer.current !== null) window.clearTimeout(draftTimer.current);
    };
  }, [draft, phase, canPlay, lockedMe, finished, send]);

  const draftRef = useRef(draft);
  draftRef.current = draft;
  const previousPhase = useRef(phase);

  // Quando a revisão começa (STOP ou fim do tempo), envia o que ainda não foi salvo.
  useEffect(() => {
    const was = previousPhase.current;
    previousPhase.current = phase;
    if (was !== "ANSWERING" || phase !== "REVIEW" || !canPlay || lockedMe) return;
    void send({ type: "submitAnswers", answers: draftRef.current });
  }, [phase, canPlay, lockedMe, send]);

  useEffect(() => {
    if (!notice) return;
    const id = window.setTimeout(() => setNotice(""), 2600);
    return () => window.clearTimeout(id);
  }, [notice]);

  async function act(action: Record<string, unknown>) {
    const ack = (await send(action)) as { ok: boolean; error?: { code: string } } | null;
    if (ack && ack.ok === false) setNotice(messageFor(ack.error ? ack.error.code : "ERROR"));
  }

  function updateDraft(category: string, value: string) {
    setDraft((prev) => {
      const next = Object.assign({}, prev);
      next[category] = value.slice(0, 40);
      return next;
    });
  }

  function nameOf(userId: string): string {
    if (!Array.isArray(players)) return "Jogador";
    const found = players.find((p) => p.userId === userId);
    return found ? found.displayName : "Jogador";
  }

  return (
    <div className="flex w-full flex-col gap-4">
      <div className="flex w-full flex-wrap items-center justify-between gap-3">
        <motion.div
          key={String(state.roundIndex ?? 1) + "-" + String(state.letter ?? "")}
          initial={{ rotate: -180, scale: 0.4, opacity: 0 }}
          animate={{ rotate: 0, scale: 1, opacity: 1 }}
          transition={{ type: "spring", stiffness: 200, damping: 14 }}
          className="grid size-14 place-items-center rounded-full bg-[color:var(--color-felt-700)] font-display text-3xl font-bold text-[color:var(--color-paper)]"
        >
          {String(state.letter ?? "")}
        </motion.div>
        <div className="flex items-center gap-2">
          {!finished && (
            <CountdownRing secs={remaining} total={phase === "ANSWERING" ? Number(state.roundSeconds ?? 90) : Number(state.reviewSeconds ?? 30)} size={38} />
          )}
          <div className="text-right text-sm text-[color:var(--color-paper)]">
            <p className="font-semibold">Rodada {Number(state.roundIndex ?? 1)}</p>
            <p>
              {finished
                ? "Encerrado"
                : phase === "ANSWERING"
                  ? "Preenchendo"
                  : state.stopCalledBy
                    ? "STOP de " + nameOf(String(state.stopCalledBy))
                    : "Revisão"}
            </p>
          </div>
        </div>
      </div>

      {notice.length > 0 && (
        <p role="alert" className="rounded-lg bg-[color:var(--color-brass-500)]/15 px-3 py-1.5 text-xs text-[color:var(--color-paper)]">
          {notice}
        </p>
      )}

      {phase === "ANSWERING" && (
        <>
          <div className="grid gap-2 sm:grid-cols-2">
            {categories.map((category: string) => (
              <label key={category} className="text-xs font-semibold text-[color:var(--color-paper)]">
                {category}
                <input
                  className="input-wood mt-1"
                  value={draft[category] ?? ""}
                  maxLength={40}
                  disabled={!canPlay || lockedMe || finished}
                  onChange={(event) => updateDraft(category, event.target.value)}
                />
              </label>
            ))}
          </div>
          <div className="flex flex-wrap items-center gap-3">
            <motion.button
              type="button"
              whileTap={canStop ? { scale: 0.9 } : undefined}
              disabled={!canStop}
              aria-describedby="stop-regra"
              onClick={() => act({ type: "callStop", answers: draft })}
              className="rounded-xl bg-[color:var(--color-brass-500)] px-5 py-3 font-display text-xl font-black text-[color:var(--color-on-brass,var(--color-ink))] disabled:cursor-not-allowed disabled:opacity-50"
            >
              STOP!
            </motion.button>
            <button
              type="button"
              disabled={finished || !canPlay || lockedMe}
              onClick={() => act({ type: "submitAnswers", answers: draft, lock: true })}
              className="rounded-xl border border-[color:var(--color-brass-500)]/50 px-4 py-2.5 text-sm font-semibold text-[color:var(--color-paper)] disabled:cursor-not-allowed disabled:opacity-50"
            >
              Entregar
            </button>
            <span className="text-xs text-[color:var(--color-paper)] opacity-75">
              {lockedMe ? "Respostas travadas" : submittedMe ? "Rascunho enviado" : "Salvando rascunho automaticamente"}
            </span>
          </div>
          <p id="stop-regra" aria-live="polite" className="text-sm text-[color:var(--color-paper)]">
            {state.stopReleased === true && Number(state.minAnswers ?? 0) > 0 ? (
              <b>Ninguém escreveu por {STOP_IDLE_SECONDS} segundos: STOP liberado para todos.</b>
            ) : missing > 0 ? (
              <>
                <b>{missing === 1 ? "Falta 1 resposta" : "Faltam " + missing + " respostas"}</b> para poder dizer STOP.
                Se ninguém escrever por {STOP_IDLE_SECONDS} segundos, ele é liberado.
              </>
            ) : (
              "STOP liberado para você."
            )}
          </p>
        </>
      )}

      {phase === "REVIEW" && <StopReview state={state} me={me} act={act} />}
    </div>
  );
}

export default StopBoard;