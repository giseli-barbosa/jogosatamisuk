"use client";

import { useLayoutEffect, useRef } from "react";
import { GAME_META, type GameSlug } from "@jogos/shared";

export interface SoloDialogProps {
  gameSlug: GameSlug;
  /** Quem vai jogar, quando não é quem clicou. */
  playerName: string | null;
  /** Quem está à mesa, mas desconectado agora. */
  awayNames: string[];
  busy: boolean;
  onConfirm: () => void;
  onWait: () => void;
  onInvite: () => void;
}

const NOTES: Record<GameSlug, string> = {
  forca: "Todas as jogadas são suas: tente descobrir a palavra antes de gastar os erros.",
  stop: "Sem ninguém para contestar, toda palavra preenchida vale ponto.",
  memoria: "Todas as jogadas são suas: encontre todos os pares.",
};

const primary =
  "rounded-xl bg-[color:var(--color-felt-700)] px-4 py-2.5 text-sm font-semibold text-[color:var(--color-paper)] transition hover:brightness-110 disabled:opacity-50 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[color:var(--color-brass-500)]";

const secondary =
  "rounded-xl border border-[color:var(--color-wood-700)]/40 px-4 py-2.5 text-sm font-semibold transition hover:bg-[color:var(--color-ivory-100)] disabled:opacity-50 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[color:var(--color-brass-500)]";

/** Aviso antes de começar sem oponente. */
export function SoloDialog({ gameSlug, playerName, awayNames, busy, onConfirm, onWait, onInvite }: SoloDialogProps) {
  const ref = useRef<HTMLDialogElement | null>(null);
  const waitRef = useRef<HTMLButtonElement | null>(null);

  // Fecha antes de sair da página, para o foco voltar ao botão que abriu o aviso.
  useLayoutEffect(() => {
    const dialog = ref.current;
    if (dialog && !dialog.open) dialog.showModal();
    // O foco começa em "Esperar": um Enter repetido não pula o aviso.
    waitRef.current?.focus();
    return () => dialog?.close();
  }, []);

  return (
    <dialog
      ref={ref}
      aria-labelledby="solo-title"
      aria-describedby="solo-text"
      onCancel={(event) => {
        event.preventDefault();
        if (!busy) onWait();
      }}
      className="card-wood m-auto w-[min(26rem,calc(100vw-2rem))] p-5 backdrop:bg-black/60"
      style={{ color: "var(--color-ink)" }}
    >
      <h2 id="solo-title" className="font-display text-xl font-bold">
        {playerName ? "Começar só com " + playerName + "?" : "Treinar sozinho?"}
      </h2>
      <p id="solo-text" className="mt-2 text-sm">
        <b>Não há oponente na sala.</b> A partida de {GAME_META[gameSlug].name} vai ser um treino.
        {playerName ? "" : " " + NOTES[gameSlug]}
      </p>
      {awayNames.length > 0 && (
        <p className="mt-2 text-sm">
          {awayNames.join(", ")} {awayNames.length === 1 ? "está reconectando" : "estão reconectando"}. Talvez valha esperar.
        </p>
      )}
      <p className="mt-2 text-sm opacity-80">Treino não conta para o ranking nem para as medalhas.</p>
      <div className="mt-4 flex flex-wrap gap-2">
        <button type="button" className={primary} disabled={busy} onClick={onConfirm}>
          {playerName ? "Começar treino" : "Treinar sozinho"}
        </button>
        <button ref={waitRef} type="button" className={secondary} disabled={busy} onClick={onWait}>
          Esperar alguém
        </button>
        <button type="button" className={secondary} disabled={busy} onClick={onInvite}>
          Copiar convite
        </button>
      </div>
    </dialog>
  );
}

export default SoloDialog;
