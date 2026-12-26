"use client";

import type { RoomSnapshot } from "@jogos/shared";
import { describeRules } from "@/lib/rules";

export interface StartPanelProps {
  room: RoomSnapshot;
  me: string | null;
  canStart: boolean;
  busy: boolean;
  onReady: (ready: boolean) => void;
  onStart: () => void;
}

/** Botão dourado. No tema claro o texto escuro some no dourado, e vira claro. */
const goldCls =
  "bg-[color:var(--color-brass-500)] text-[color:var(--color-on-brass,var(--color-ink))]";

const focusCls =
  " focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[color:var(--color-brass-300)]";

/** O que todos veem antes da partida: as regras que valem, quem falta e os botões de pronto e iniciar. */
export function StartPanel({ room, me, canStart, busy, onReady, onStart }: StartPanelProps) {
  const isHost = room.hostId === me;
  const mySeat = room.players.find((seat) => seat.userId === me);
  const connected = room.players.filter((seat) => seat.connected);
  const missing = connected.filter((seat) => !seat.ready);
  const hostAlone = connected.length === 1 && connected[0].userId === room.hostId;
  const hostName = [...room.players, ...room.spectators].find((entry) => entry.userId === room.hostId)?.displayName;
  const host = hostName ?? "O anfitrião";

  let text = "Ninguém sentado à mesa.";
  if (hostAlone) {
    text = isHost ? "Você está sozinho à mesa. Convide alguém ou inicie um treino." : "Só " + host + " está à mesa por enquanto.";
  }
  else if (missing.length > 0) {
    text = "Falta ficar pronto: " + missing.map((seat) => (seat.userId === me ? "você" : seat.displayName)).join(", ") + ".";
  } else if (connected.length > 0) text = isHost ? "Todos prontos. É só iniciar." : "Todos prontos. " + host + " inicia a partida.";

  return (
    <div className="py-6 text-center text-[color:var(--color-paper)] sm:py-10">
      <p className="font-display text-xl font-bold">Aguardando o início</p>
      <p role="status" className="mt-2 text-sm">
        {text}
      </p>

      <h2 className="mt-5 text-xs font-bold uppercase tracking-[0.18em] text-[color:var(--color-brass-300)]">Regras desta sala</h2>
      <ul className="mt-2 flex flex-wrap justify-center gap-2">
        {describeRules(room.gameSlug, room.settings).map((rule) => (
          <li
            key={rule.key}
            className="rounded-2xl border border-[color:var(--color-brass-500)]/50 bg-[color:var(--color-felt-900)]/50 px-3 py-1 text-sm"
          >
            {rule.label}: <b className="text-[color:var(--color-rule,var(--color-brass-300))]">{rule.value}</b>
          </li>
        ))}
      </ul>
      <p className="mt-2 text-xs opacity-75">
        {isHost ? "Você muda as regras no painel da mesa, e todos veem na hora." : host + " escolhe as regras, e elas aparecem aqui na hora."}
      </p>

      <div className="mt-5 flex flex-wrap justify-center gap-2">
        {mySeat && !hostAlone && (
          <button
            type="button"
            disabled={busy}
            onClick={() => onReady(!mySeat.ready)}
            className={
              "min-h-11 rounded-xl px-5 text-sm font-bold transition disabled:opacity-50" +
              focusCls +
              (mySeat.ready
                ? " border border-[color:var(--color-brass-500)]/60"
                : " " + goldCls)
            }
          >
            {mySeat.ready ? "Cancelar prontidão" : "Estou pronto"}
          </button>
        )}
        {isHost && (
          <button
            type="button"
            disabled={busy || !canStart}
            onClick={onStart}
            className={
              goldCls +
              " min-h-11 rounded-xl px-5 text-sm font-bold transition disabled:cursor-not-allowed disabled:opacity-50" +
              focusCls
            }
          >
            Iniciar partida
          </button>
        )}
      </div>
    </div>
  );
}

export default StartPanel;
