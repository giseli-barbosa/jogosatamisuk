"use client";

import { GAME_META } from "@jogos/shared";
import { listMatches, type AdminMatch } from "@/lib/api";
import { errorClass, formatDateTime, mutedClass, tagClass, useLoad } from "./useLoad";

const STATUS = { RUNNING: "em andamento", FINISHED: "terminada", ABORTED: "interrompida", PRACTICE: "treino" };

export default function MatchesTab() {
  const { data, error } = useLoad(listMatches);
  const winners = (match: AdminMatch) => match.players.filter((player) => player.isWinner).length;
  return (
    <section className="mt-5" aria-label="Partidas recentes">
      {error && <p role="alert" className={errorClass}>{error}</p>}
      {!data && !error && <p className={mutedClass}>Carregando partidas.</p>}
      {data && data.length === 0 && <p className={mutedClass}>Nenhuma partida ainda.</p>}
      <ul className="space-y-2">
        {data?.map((match) => (
          <li key={match.id} className="card-wood p-4">
            <p className="flex flex-wrap items-center gap-2 text-sm font-bold text-felt-700">
              {GAME_META[match.gameSlug].name}
              <span className={tagClass}>{STATUS[match.status]}</span>
            </p>
            <p className="mt-1 text-xs text-felt-500">
              {formatDateTime(match.startedAt)} · sala {match.roomCode} · anfitrião {match.host.displayName} ·{" "}
              {match.roundsTotal} rodada(s)
              {match.status === "FINISHED" && winners(match) === 0 ? " · sem vencedor" : ""}
            </p>
            <ul className="mt-2 flex flex-wrap gap-x-4 gap-y-1 text-xs text-felt-700">
              {match.players.map((player) => (
                <li key={player.user.id} className={player.isWinner ? "font-bold" : ""}>
                  {match.status === "FINISHED" ? player.placement + ". " : ""}
                  {player.user.displayName}
                  {match.status === "RUNNING" ? "" : ` (${player.finalScore} pts)`}
                  {player.isWinner ? (winners(match) > 1 ? " · empatou em 1.º" : " · venceu") : ""}
                </li>
              ))}
            </ul>
          </li>
        ))}
      </ul>
    </section>
  );
}
