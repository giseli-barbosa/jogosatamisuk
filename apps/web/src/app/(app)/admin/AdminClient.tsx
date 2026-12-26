"use client";

import { useState } from "react";
import { getOverview } from "@/lib/api";
import ActionsTab from "./ActionsTab";
import InvitesTab from "./InvitesTab";
import MatchesTab from "./MatchesTab";
import RoomsTab from "./RoomsTab";
import UsersTab from "./UsersTab";
import { errorClass, useLoad } from "./useLoad";

const TABS = [
  { id: "usuarios", label: "Usuários", Panel: UsersTab },
  { id: "salas", label: "Salas ao vivo", Panel: RoomsTab },
  { id: "partidas", label: "Partidas", Panel: MatchesTab },
  { id: "convites", label: "Convites", Panel: InvitesTab },
  { id: "registro", label: "Registro", Panel: ActionsTab },
] as const;

export default function AdminClient() {
  const [tab, setTab] = useState<(typeof TABS)[number]["id"]>("usuarios");
  const { data, error, reload } = useLoad(getOverview);
  const active = TABS.find((entry) => entry.id === tab) ?? TABS[0];

  const totals = [
    ["Usuários cadastrados", data?.users],
    ["Salas abertas", data?.openRooms],
    ["Partidas hoje", data?.matchesToday],
  ] as const;

  return (
    <div className="mx-auto w-full max-w-4xl px-4 py-8">
      <h1 className="font-display text-3xl font-bold text-ivory-50">Administração</h1>

      <dl className="mt-5 grid grid-cols-3 gap-2 sm:gap-3" aria-label="Visão geral">
        {totals.map(([label, value]) => (
          <div key={label} className="card-wood p-3 sm:p-4">
            <dt className="text-xs text-felt-500">{label}</dt>
            <dd className="mt-1 text-2xl font-bold text-felt-700">{value ?? "—"}</dd>
          </div>
        ))}
      </dl>
      {error && <p role="alert" className={errorClass}>{error}</p>}

      {data && !data.emailEnabled && (
        <p role="status" className={errorClass}>
          O envio de e-mails está desligado: contas novas entram sem confirmar o e-mail. Configure a chave do
          Resend no servidor.
        </p>
      )}

      <nav aria-label="Seções do painel" className="mt-6 flex flex-wrap gap-1">
        {TABS.map((entry) => (
          <button
            key={entry.id}
            type="button"
            aria-pressed={tab === entry.id}
            onClick={() => {
              setTab(entry.id);
              void reload();
            }}
            className={
              "rounded-full px-4 py-1.5 text-sm font-semibold transition focus-visible:outline focus-visible:outline-2 focus-visible:outline-brass-300 " +
              (tab === entry.id ? "bg-brass-500 text-felt-900" : "text-ivory-100 hover:bg-felt-700")
            }
          >
            {entry.label}
          </button>
        ))}
      </nav>

      <active.Panel />
    </div>
  );
}
