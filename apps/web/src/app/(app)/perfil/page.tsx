// apps/web/src/app/(app)/perfil/page.tsx
"use client";

import { useEffect, useState } from "react";
import { GAME_META, type PublicUser } from "@jogos/shared";
import {
  getAccount,
  getAchievements,
  getHistory,
  getMe,
  getMyRanking,
  type Account,
  type AchievementRow,
  type HistoryRow,
} from "@/lib/api";
import AccountForms from "./AccountForms";

const TIER_STYLES: Record<string, string> = {
  BRONZE: "bg-brass-500/15 text-brass-500 border-brass-500/40",
  SILVER: "bg-ivory-100 text-felt-500 border-felt-500/40",
  GOLD: "bg-brass-300/25 text-brass-300 border-brass-300/50",
};

const TIER_LABEL: Record<string, string> = {
  BRONZE: "Bronze",
  SILVER: "Prata",
  GOLD: "Ouro",
};

function formatDateTime(value: string | null): string {
  if (!value) return "sem data";
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return "sem data";
  return date.toLocaleDateString("pt-BR") + " " + date.toLocaleTimeString("pt-BR", { hour: "2-digit", minute: "2-digit" });
}

export default function PerfilPage() {
  const [user, setUser] = useState<PublicUser | null>(null);
  const [achievements, setAchievements] = useState<AchievementRow[]>([]);
  const [history, setHistory] = useState<HistoryRow[]>([]);
  const [account, setAccount] = useState<Account | null>(null);
  const [ranking, setRanking] = useState<Awaited<ReturnType<typeof getMyRanking>>>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");

  useEffect(() => {
    let alive = true;
    setLoading(true);
    setError("");
    Promise.all([getMe(), getAchievements(), getHistory(), getAccount(), getMyRanking()])
      .then(([me, ach, hist, acc, rank]) => {
        if (!alive) return;
        setUser(me);
        setAchievements(ach);
        setHistory(hist);
        setAccount(acc);
        setRanking(rank);
        setLoading(false);
      })
      .catch(() => {
        if (!alive) return;
        setError("Não foi possível carregar o seu perfil.");
        setLoading(false);
      });
    return () => {
      alive = false;
    };
  }, []);

  return (
    <main className="mx-auto w-full max-w-3xl px-4 py-8">
      <header className="flex items-center gap-4">
        <span
          aria-hidden="true"
          className="grid size-14 place-items-center rounded-full border-2 border-brass-500/60 bg-felt-700 font-display text-2xl font-bold text-ivory-50"
        >
          {user ? user.displayName.trim().charAt(0).toUpperCase() : "?"}
        </span>
        <div>
          <h1 className="font-display text-2xl font-bold text-ivory-50">{user ? user.displayName : "Carregando"}</h1>
          <p className="text-sm text-ivory-100/70">
            {user && user.role === "ADMIN" ? "Anfitrião geral" : "Jogador"}
          </p>
        </div>
      </header>

      {error.length > 0 && (
        <p role="alert" className="mt-4 rounded-lg bg-brass-500/10 px-3 py-2 text-sm text-brass-300">
          {error}
        </p>
      )}

      {loading && <p className="mt-6 text-sm text-ivory-100/70">Carregando perfil.</p>}

      {!loading && (
        <>
          <section className="mt-8" aria-label="Meu ranking">
            <h2 className="font-display text-lg font-bold text-ivory-50">Meu ranking</h2>
            {ranking ? (
              <dl className="mt-3 grid grid-cols-2 gap-2 sm:grid-cols-4">
                {[
                  ["Posição", `${ranking.position}º de ${ranking.total}`],
                  ["Vitórias", ranking.wins],
                  ["Partidas", ranking.matches],
                  ["Pontos", ranking.points],
                ].map(([label, value]) => (
                  <div key={label} className="card-wood p-3">
                    <dt className="text-xs text-felt-500">{label}</dt>
                    <dd className="mt-1 text-lg font-bold text-felt-700">{value}</dd>
                  </div>
                ))}
              </dl>
            ) : (
              <p className="mt-2 text-sm text-ivory-100/70">Termine uma partida para entrar no ranking.</p>
            )}
          </section>

          <section className="mt-8" aria-label="Medalhas">
            <h2 className="font-display text-lg font-bold text-ivory-50">Medalhas</h2>
            {achievements.length === 0 ? (
              <p className="mt-2 text-sm text-ivory-100/70">Você ainda não desbloqueou medalhas. Jogue para conquistar a primeira.</p>
            ) : (
              <div className="mt-3 grid gap-2 sm:grid-cols-2 lg:grid-cols-3">
                {achievements.map((entry) => {
                  const tier = entry.achievement.tier;
                  const tierClass = TIER_STYLES[tier] ?? TIER_STYLES.BRONZE;
                  return (
                    <div key={entry.id} className="card-wood p-4">
                      <span
                        className={
                          "inline-block rounded-full border px-2 py-0.5 text-[10px] font-bold uppercase tracking-wide " + tierClass
                        }
                      >
                        {TIER_LABEL[tier] ?? tier}
                      </span>
                      <p className="mt-2 text-sm font-bold text-felt-700">{entry.achievement.name}</p>
                      <p className="mt-1 text-xs text-felt-500">{entry.achievement.description}</p>
                      <p className="mt-2 text-[11px] text-felt-500">{formatDateTime(entry.unlockedAt)}</p>
                    </div>
                  );
                })}
              </div>
            )}
          </section>

          <section className="mt-8" aria-label="Histórico de partidas">
            <h2 className="font-display text-lg font-bold text-ivory-50">Últimas partidas</h2>
            {history.length === 0 ? (
              <p className="mt-2 text-sm text-ivory-100/70">Nenhuma partida finalizada ainda.</p>
            ) : (
              <ul className="mt-3 space-y-2">
                {history.map((entry) => (
                  <li key={entry.id} className="card-wood flex items-center gap-3 p-3">
                    <div className="min-w-0 flex-1">
                      <p className="text-sm font-bold text-felt-700">{GAME_META[entry.match.gameSlug].name}</p>
                      <p className="text-xs text-felt-500">
                        {entry.match.roundsTotal} rodada(s) · {formatDateTime(entry.match.endedAt)}
                      </p>
                    </div>
                    <div className="text-right">
                      <p className={"text-sm font-bold " + (entry.isWinner ? "text-brass-500" : "text-felt-700")}>
                        {entry.winners === 0
                          ? "Sem vencedor"
                          : entry.placement + ". lugar" + (entry.isWinner && entry.winners > 1 ? " (empate)" : "")}
                      </p>
                      <p className="text-xs text-felt-500">{entry.finalScore} pts</p>
                    </div>
                  </li>
                ))}
              </ul>
            )}
          </section>

          {user && account && <AccountForms user={user} account={account} onChange={setAccount} onRename={setUser} />}
        </>
      )}
    </main>
  );
}