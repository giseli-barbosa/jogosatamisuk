"use client";

import { useEffect, useState } from "react";
import { GAME_META } from "@jogos/shared";
import { closeRoom, listRooms } from "@/lib/api";
import { errorText } from "@/lib/messages";
import ConfirmButton from "@/components/ui/ConfirmButton";
import { errorClass, formatDateTime, mutedClass, tagClass, useLoad } from "./useLoad";

const REFRESH_MS = 10_000;

export default function RoomsTab() {
  const { data, error, setError, reload } = useLoad(listRooms);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    const timer = window.setInterval(() => void reload(), REFRESH_MS);
    return () => window.clearInterval(timer);
  }, [reload]);

  async function close(code: string) {
    setBusy(true);
    try {
      await closeRoom(code);
      await reload();
    } catch (err) {
      setError(errorText(err));
    } finally {
      setBusy(false);
    }
  }

  return (
    <section className="mt-5" aria-label="Salas ao vivo">
      {error && <p role="alert" className={errorClass}>{error}</p>}
      {!data && !error && <p className={mutedClass}>Carregando salas.</p>}
      {data && data.length === 0 && <p className={mutedClass}>Nenhuma sala aberta agora.</p>}
      <ul className="space-y-2">
        {data?.map((room) => (
          <li key={room.code} className="card-wood flex flex-wrap items-center gap-x-4 gap-y-3 p-4">
            <div className="min-w-0 flex-1 basis-56">
              <p className="flex flex-wrap items-center gap-2 text-sm font-bold text-felt-700">
                {GAME_META[room.gameSlug].name} · {room.code}
                <span className={tagClass}>{room.phase === "LOBBY" ? "no lobby" : "em partida"}</span>
              </p>
              <p className="mt-1 text-xs text-felt-500">
                Aberta em {formatDateTime(room.createdAt)} · anfitrião: {room.hostName ?? "ninguém"}
              </p>
              <p className="mt-1 text-xs text-felt-700">
                Na mesa ({room.players.length}/{room.seatsMax}):{" "}
                {room.players
                  .map((player) => player.displayName + (player.connected ? "" : " (caiu)"))
                  .join(", ") || "ninguém"}
              </p>
              {room.spectators.length > 0 && (
                <p className="text-xs text-felt-700">
                  Assistindo: {room.spectators.map((viewer) => viewer.displayName).join(", ")}
                </p>
              )}
            </div>
            <ConfirmButton
              label="Encerrar sala"
              confirmLabel="Encerrar para todos?"
              disabled={busy}
              onConfirm={() => close(room.code)}
            />
          </li>
        ))}
      </ul>
    </section>
  );
}
