"use client";

import { useCallback, useState } from "react";
import { listActions } from "@/lib/api";
import { errorClass, formatDateTime, mutedClass, useLoad } from "./useLoad";

const ACTIONS: Record<string, string> = {
  INVITE_CREATED: "criou um convite",
  INVITE_REVOKED: "revogou um convite",
  USER_ACTIVATED: "ativou a conta",
  USER_DEACTIVATED: "desativou a conta",
  USER_PROMOTED: "deu acesso ao painel",
  USER_DEMOTED: "tirou o acesso ao painel",
  USER_RELEASED: "liberou a entrada sem confirmar o e-mail",
  RESET_LINK_CREATED: "gerou um link de nova senha",
  ROOM_CLOSED: "encerrou a sala",
  SIGNUP_CLOSED: "ligou o cadastro só com convite",
  SIGNUP_OPENED: "abriu o cadastro para todos",
};

const pagerClass =
  "rounded-full px-4 py-1.5 font-semibold text-ivory-100 transition hover:bg-felt-700 disabled:opacity-40 disabled:hover:bg-transparent";

export default function ActionsTab() {
  const [page, setPage] = useState(1);
  const load = useCallback(() => listActions(page), [page]);
  const { data, error } = useLoad(load);

  return (
    <section className="mt-5" aria-label="Registro de ações">
      {error && <p role="alert" className={errorClass}>{error}</p>}
      {!data && !error && <p className={mutedClass}>Carregando registro.</p>}
      {data && data.actions.length === 0 && <p className={mutedClass}>Nada registrado ainda.</p>}
      <ul className="space-y-2">
        {data?.actions.map((entry) => (
          <li key={entry.id} className="card-wood p-4">
            <p className="break-words text-sm text-felt-700">
              <b>{entry.actorName}</b> {ACTIONS[entry.action] ?? entry.action}
              {entry.targetName && <>: <b>{entry.targetName}</b></>}
            </p>
            <p className="mt-1 break-words text-xs text-felt-500">
              {formatDateTime(entry.createdAt)}
              {entry.detail && ` · ${entry.detail}`}
            </p>
          </li>
        ))}
      </ul>
      {data && data.pages > 1 && (
        <nav aria-label="Páginas do registro" className="mt-4 flex items-center justify-center gap-3 text-sm text-ivory-100">
          <button type="button" className={pagerClass} disabled={page <= 1} onClick={() => setPage(page - 1)}>
            Mais recentes
          </button>
          <span>
            {page} de {data.pages}
          </span>
          <button type="button" className={pagerClass} disabled={page >= data.pages} onClick={() => setPage(page + 1)}>
            Mais antigas
          </button>
        </nav>
      )}
    </section>
  );
}
