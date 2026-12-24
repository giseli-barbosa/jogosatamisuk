// apps/web/src/app/(app)/ranking/page.tsx
"use client";

import { useEffect, useState } from "react";
import { GAME_META, GAME_SLUGS, type GameSlug } from "@jogos/shared";
import { getRanking, type RankingRow } from "@/lib/api";

function medalFor(placement: number): string {
  if (placement === 1) return "🥇";
  if (placement === 2) return "🥈";
  if (placement === 3) return "🥉";
  return String(placement);
}

export default function RankingPage() {
  const [game, setGame] = useState<GameSlug | undefined>(undefined);
  const [rows, setRows] = useState<RankingRow[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");

  useEffect(() => {
    let alive = true;
    setLoading(true);
    setError("");
    getRanking(game)
      .then((data) => {
        if (!alive) return;
        setRows(data);
        setLoading(false);
      })
      .catch(() => {
        if (!alive) return;
        setError("Não foi possível carregar o ranking.");
        setLoading(false);
      });
    return () => {
      alive = false;
    };
  }, [game]);

  return (
    <main className="mx-auto w-full max-w-3xl px-4 py-8">
      <header>
        <h1 className="font-display text-3xl font-bold text-ivory-50">Ranking</h1>
        <p className="mt-1 text-sm text-ivory-100/70">Vitórias primeiro, depois pontos acumulados.</p>
      </header>

      <div className="mt-5 flex flex-wrap gap-2" role="tablist" aria-label="Filtro por jogo">
        <button
          type="button"
          role="tab"
          aria-selected={game === undefined}
          onClick={() => setGame(undefined)}
          className={
            "rounded-full px-4 py-1.5 text-sm font-semibold transition " +
            (game === undefined ? "bg-brass-500 text-felt-900" : "border border-brass-500/40 text-ivory-100 hover:bg-felt-700")
          }
        >
          Geral
        </button>
        {GAME_SLUGS.map((slug) => (
          <button
            key={slug}
            type="button"
            role="tab"
            aria-selected={game === slug}
            onClick={() => setGame(slug)}
            className={
              "rounded-full px-4 py-1.5 text-sm font-semibold transition " +
              (game === slug ? "bg-brass-500 text-felt-900" : "border border-brass-500/40 text-ivory-100 hover:bg-felt-700")
            }
          >
            {GAME_META[slug].name}
          </button>
        ))}
      </div>

      {error.length > 0 && (
        <p role="alert" className="mt-4 rounded-lg bg-brass-500/10 px-3 py-2 text-sm text-brass-300">
          {error}
        </p>
      )}

      {loading && <p className="mt-6 text-sm text-ivory-100/70">Carregando ranking.</p>}

      {!loading && rows.length === 0 && !error && (
        <div className="card-wood mt-6 p-6 text-center">
          <p className="font-display text-lg font-bold text-felt-700">Ainda não há resultados.</p>
          <p className="mt-1 text-sm text-felt-500">Jogue uma partida para aparecer aqui.</p>
        </div>
      )}

      {!loading && rows.length > 0 && (
        <ol className="mt-6 space-y-2" aria-label="Classificação">
          {rows.map((row, index) => (
            <li key={row.userId} className="card-wood flex items-center gap-3 p-3">
              <span className="w-9 text-center font-display text-xl font-bold text-brass-500" aria-hidden="true">
                {medalFor(index + 1)}
              </span>
              <span
                aria-hidden="true"
                className="grid size-10 place-items-center rounded-full bg-felt-700 font-display font-bold text-ivory-50"
              >
                {row.name.trim().charAt(0).toUpperCase()}
              </span>
              <div className="min-w-0 flex-1">
                <p className="truncate text-sm font-bold text-felt-700">{row.name}</p>
                <p className="text-xs text-felt-500">{row.matches} partidas</p>
              </div>
              <div className="text-right">
                <p className="text-sm font-bold text-felt-700">{row.wins} vitórias</p>
                <p className="text-xs text-brass-500">{row.points} pts</p>
              </div>
            </li>
          ))}
        </ol>
      )}
    </main>
  );
}