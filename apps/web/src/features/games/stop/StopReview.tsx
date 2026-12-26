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
const voteCls = "min-h-10 rounded-lg border font-bold transition " + focusCls + " ";
const chosenCls = "border-transparent bg-[color:var(--color-brass-500)] text-[color:var(--color-on-brass,var(--color-ink))]";
const idleCls =
  "border-[color:var(--color-brass-500)]/60 text-[color:var(--color-paper)] hover:bg-[color:var(--color-felt-500)]";

function votes(count: number): string {
  return count === 1 ? "1 voto" : count + " votos";
}

export function StopReview({ state, me, act }: StopReviewProps) {
  const categories: string[] = Array.isArray(state.categories) ? state.categories : [];
  const players: string[] = Array.isArray(state.players) ? state.players : [];
  const contests: Contest[] = Array.isArray(state.contests) ? state.contests : [];
  const voting: string[] = Array.isArray(state.voting) ? state.voting : [];
  const done: string[] = Array.isArray(state.done) ? state.done : [];
  const finished = state.finished === true;
  const solo = players.length === 1;
  const canVote = state.canVote === true && !finished;
  const doneMe = me !== null && done.includes(me);
  const waiting = canVote
    ? contests.filter((contest) => contest.myVote === null && !contest.authors.includes(String(me))).length
    : 0;

  let notice = "Os jogadores estão conferindo as palavras.";
  if (finished) notice = "Resultado da rodada";
  else if (waiting > 0) notice = waiting === 1 ? "1 palavra espera o seu voto" : waiting + " palavras esperam o seu voto";
  else if (solo) notice = "Treino: confira as suas palavras.";
  else if (canVote) notice = "Alguma palavra não vale? Conteste.";

  const wordOf = (userId: string, category: string) => String(state.answers?.[userId]?.[category] ?? "");

  return (
    <div className="flex flex-col gap-4 text-[color:var(--color-paper)]">
      {/* Sempre presente, para as palavras não mudarem de lugar. Ao rolar, para logo abaixo do cabeçalho do site. */}
      <p
        role="status"
        className={
          "rounded-xl px-4 py-2 text-center text-sm font-bold " +
          (waiting > 0
            ? "sticky top-[6.5rem] z-10 bg-[color:var(--color-brass-500)] text-[color:var(--color-on-brass,var(--color-ink))] shadow-lg sm:top-[4.5rem]"
            : "bg-[color:var(--color-felt-900)]/40")
        }
      >
        {notice}
      </p>

      <div className="grid grid-cols-1 gap-3 lg:grid-cols-2">
        {categories.map((category) => (
          <section
            key={category}
            aria-label={category}
            className="rounded-2xl border border-[color:var(--color-brass-500)]/30 bg-[color:var(--color-felt-900)]/40 p-3"
          >
            <h3 className="font-display text-base font-bold text-[color:var(--color-rule,var(--color-brass-300))]">{category}</h3>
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
                  <li key={userId} className="flex items-center gap-3 py-2">
                    <div className="min-w-0 flex-1">
                      <p className="flex gap-1 text-xs">
                        <span className="truncate opacity-75">
                          {name}
                          {userId === me ? " (você)" : ""}
                        </span>
                        {contest && !finished && (
                          <b className="shrink-0 text-[color:var(--color-rule,var(--color-brass-300))]">
                            {contest.annulled
                              ? "· caindo"
                              : (contest.missing === 1 ? "· falta 1" : "· faltam " + contest.missing) + " para cair"}
                          </b>
                        )}
                      </p>
                      <p
                        className={
                          "break-words text-base font-bold leading-tight sm:text-lg " +
                          (word.length === 0 ? "opacity-40" : contest?.annulled ? "line-through opacity-60" : "")
                        }
                      >
                        {word.length > 0 ? word : "—"}
                      </p>
                    </div>

                    {/* Largura fixa: a votação ocupa o lugar do “Contestar” sem mexer nas outras linhas. */}
                    {word.length > 0 && (
                      <div className="flex w-[7.5rem] shrink-0 justify-end gap-1.5">
                        {finished ? (
                          <span className="rounded-full border border-[color:var(--color-brass-500)]/60 px-2.5 py-0.5 text-sm font-bold">
                            {contest?.annulled ? "anulada" : points + " pts"}
                          </span>
                        ) : votable && contest ? (
                          <div className="flex w-full gap-1.5" role="group" aria-label={"Voto sobre “" + word + "”, de " + name}>
                            {[true, false].map((valid) => {
                              const label = valid ? "Vale" : "Não vale";
                              const count = valid ? contest.favor : contest.against;
                              return (
                                <button
                                  key={label}
                                  type="button"
                                  aria-label={label + ", " + votes(count)}
                                  aria-pressed={contest.myVote === valid}
                                  onClick={() => act({ type: "vote", ...target, valid })}
                                  className={
                                    voteCls +
                                    (valid ? "flex-1 " : "w-[4.25rem] ") +
                                    "text-xs leading-tight " +
                                    (contest.myVote === valid ? chosenCls : idleCls)
                                  }
                                >
                                  {label}
                                  <span className="block">{(valid ? "✓ " : "✗ ") + count}</span>
                                </button>
                              );
                            })}
                          </div>
                        ) : votable ? (
                          <button
                            type="button"
                            onClick={() => act({ type: "challenge", ...target })}
                            aria-label={"Contestar “" + word + "”, de " + name + ", em " + category}
                            className={voteCls + "px-3 text-sm " + idleCls}
                          >
                            Contestar
                          </button>
                        ) : contest ? (
                          <p className="text-right text-xs leading-tight">
                            Vale: <b>{contest.favor}</b>
                            <br />
                            Não vale: <b>{contest.against}</b>
                          </p>
                        ) : null}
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
              "rounded-xl bg-[color:var(--color-brass-500)] px-5 py-2.5 text-sm font-bold text-[color:var(--color-on-brass,var(--color-ink))] disabled:opacity-60 " +
              focusCls
            }
          >
            {doneMe ? "Esperando os outros" : "Pronto, já conferi"}
          </button>
          {!solo && (
            <span className="text-xs opacity-75">
              {done.filter((id) => voting.includes(id)).length} de {voting.length} prontos
            </span>
          )}
        </div>
      )}
      <p className="text-xs opacity-75">
        {solo
          ? "Sem oponente não há contestação: cada palavra preenchida vale 10 pontos."
          : "A palavra cai com mais “Não vale” do que “Vale” e pelo menos 2 votos contra (1, se só uma pessoa puder votar). Pontos: 10 única, 5 repetida, 0 vazia ou anulada."}
      </p>
    </div>
  );
}

export default StopReview;
