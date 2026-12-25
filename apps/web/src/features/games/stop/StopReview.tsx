// apps/web/src/features/games/stop/StopReview.tsx
"use client";

import { normalizeAnswer } from "@jogos/shared";

interface Contest {
  cat: string;
  authors: string[];
  against: number;
  favor: number;
  missing: number;
  annulled: boolean;
  myVote: boolean | null;
}

export interface StopReviewProps {
  state: any;
  me: string | null;
  act: (action: Record<string, unknown>) => Promise<void>;
}

const focusCls =
  "focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[color:var(--color-brass-300)]";
const voteCls = "min-h-10 rounded-lg border px-3 text-sm font-bold transition " + focusCls + " ";
const chosenCls = "border-transparent bg-[color:var(--color-brass-500)] text-[color:var(--color-ink)]";
const idleCls =
  "border-[color:var(--color-brass-500)]/60 text-[color:var(--color-paper)] hover:bg-[color:var(--color-felt-500)]";

export function StopReview({ state, me, act }: StopReviewProps) {
  const categories: string[] = Array.isArray(state.categories) ? state.categories : [];
  const players: string[] = Array.isArray(state.players) ? state.players : [];
  const contests: Contest[] = Array.isArray(state.contests) ? state.contests : [];
  const voting: string[] = Array.isArray(state.voting) ? state.voting : [];
  const done: string[] = Array.isArray(state.done) ? state.done : [];
  const finished = state.finished === true;
  const canVote = state.canVote === true && !finished;
  const doneMe = me !== null && done.includes(me);
  const waiting = canVote
    ? contests.filter((contest) => contest.myVote === null && !contest.authors.includes(String(me))).length
    : 0;

  const wordOf = (userId: string, category: string) => String(state.answers?.[userId]?.[category] ?? "");

  return (
    <div className="flex flex-col gap-4 text-[color:var(--color-paper)]">
      {waiting > 0 && (
        <p
          role="status"
          className="sticky top-2 z-10 rounded-xl bg-[color:var(--color-brass-500)] px-4 py-2 text-center text-sm font-bold text-[color:var(--color-ink)] shadow-lg"
        >
          {waiting === 1 ? "1 palavra espera o seu voto" : waiting + " palavras esperam o seu voto"}
        </p>
      )}

      <div className="grid gap-3 lg:grid-cols-2">
        {categories.map((category) => (
          <section
            key={category}
            aria-label={category}
            className="rounded-2xl border border-[color:var(--color-brass-500)]/30 bg-[color:var(--color-felt-900)]/40 p-3"
          >
            <h3 className="font-display text-base font-bold text-[color:var(--color-brass-300)]">{category}</h3>
            <ul className="mt-1 divide-y divide-[color:var(--color-brass-500)]/15">
              {players.map((userId) => {
                const word = wordOf(userId, category);
                const name = String(state.names?.[userId] ?? "Jogador");
                const contest = contests.find((item) => item.cat === category && item.authors.includes(userId));
                const mine =
                  me !== null &&
                  (userId === me || (word.length > 0 && normalizeAnswer(word) === normalizeAnswer(wordOf(me, category))));
                const votable = canVote && !mine && word.length > 0;
                const target = { targetUserId: userId, category };
                const points = Number(state.breakdown?.[userId]?.[category] ?? 0);
                return (
                  <li key={userId} className="py-2">
                    <div className="flex items-center gap-3">
                      <div className="min-w-0 flex-1">
                        <p className="truncate text-xs opacity-75">
                          {name}
                          {userId === me ? " (você)" : ""}
                        </p>
                        <p
                          className={
                            "break-words text-lg font-bold leading-tight " +
                            (word.length === 0 ? "opacity-40" : contest?.annulled ? "line-through opacity-60" : "")
                          }
                        >
                          {word.length > 0 ? word : "—"}
                        </p>
                      </div>
                      {finished && word.length > 0 && (
                        <span className="shrink-0 rounded-full border border-[color:var(--color-brass-500)]/60 px-2.5 py-0.5 text-sm font-bold">
                          {contest?.annulled ? "anulada" : points + " pts"}
                        </span>
                      )}
                      {votable && !contest && (
                        <button
                          type="button"
                          onClick={() => act({ type: "challenge", ...target })}
                          aria-label={"Contestar “" + word + "”, de " + name + ", em " + category}
                          className={voteCls + "shrink-0 " + idleCls}
                        >
                          Contestar
                        </button>
                      )}
                    </div>

                    {contest && !finished && (
                      <div className="mt-2 rounded-xl bg-[color:var(--color-brass-500)]/15 p-2">
                        <p className="text-xs">
                          <b>{contest.annulled ? "Por enquanto, cai." : "Em votação."}</b> Não vale: {contest.against} · Vale:{" "}
                          {contest.favor}
                          {contest.missing > 0 &&
                            (contest.missing === 1 ? " · falta 1 voto para cair" : " · faltam " + contest.missing + " votos para cair")}
                        </p>
                        {votable && (
                          <div className="mt-2 flex gap-2" role="group" aria-label={"Voto sobre “" + word + "”, de " + name}>
                            <button
                              type="button"
                              aria-pressed={contest.myVote === true}
                              onClick={() => act({ type: "vote", ...target, valid: true })}
                              className={voteCls + "flex-1 " + (contest.myVote === true ? chosenCls : idleCls)}
                            >
                              ✓ Vale
                            </button>
                            <button
                              type="button"
                              aria-pressed={contest.myVote === false}
                              onClick={() => act({ type: "vote", ...target, valid: false })}
                              className={voteCls + "flex-1 " + (contest.myVote === false ? chosenCls : idleCls)}
                            >
                              ✗ Não vale
                            </button>
                          </div>
                        )}
                      </div>
                    )}
                  </li>
                );
              })}
            </ul>
          </section>
        ))}
      </div>

      {canVote && (
        <div className="flex flex-wrap items-center gap-3">
          <button
            type="button"
            disabled={doneMe}
            onClick={() => act({ type: "reviewDone" })}
            className={
              "rounded-xl bg-[color:var(--color-brass-500)] px-5 py-2.5 text-sm font-bold text-[color:var(--color-ink)] disabled:opacity-60 " +
              focusCls
            }
          >
            {doneMe ? "Esperando os outros" : "Pronto, já conferi"}
          </button>
          <span className="text-xs opacity-75">
            {done.filter((id) => voting.includes(id)).length} de {voting.length} prontos
          </span>
        </div>
      )}
      <p className="text-xs opacity-75">
        A palavra cai com mais “Não vale” do que “Vale” e pelo menos 2 votos contra (1, se só uma pessoa puder votar).
        Pontos: 10 única, 5 repetida, 0 vazia ou anulada.
      </p>
    </div>
  );
}

export default StopReview;
