// apps/web/src/app/(app)/salao/page.tsx
"use client";

import { useCallback, useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { C2S, GAME_META, GAME_SLUGS, type GameSlug, type RoomSnapshot } from "@jogos/shared";
import { getSocket } from "@/lib/socket";

const ROOM_CODE_PATTERN = /^[A-HJ-NP-Z2-9]{6}$/;

export default function SalaoPage() {
  const router = useRouter();
  const [joinCode, setJoinCode] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [connected, setConnected] = useState(false);

  useEffect(() => {
    const socket = getSocket();
    setConnected(socket.connected);
    const onConnect = () => setConnected(true);
    const onDisconnect = () => setConnected(false);
    socket.on("connect", onConnect);
    socket.on("disconnect", onDisconnect);
    return () => {
      socket.off("connect", onConnect);
      socket.off("disconnect", onDisconnect);
    };
  }, []);

  const createRoom = useCallback(
    (gameSlug: GameSlug) => {
      if (busy) return;
      setBusy(true);
      setError("");
      const socket = getSocket();
      if (!socket.connected) {
        setError("Sem conexão com o servidor. Recarregue a página.");
        setBusy(false);
        return;
      }
      socket.emit(C2S.ROOM_CREATE, { gameSlug }, (ack: { ok: boolean; data?: { room: RoomSnapshot }; error?: { code: string } }) => {
        setBusy(false);
        if (ack && ack.ok && ack.data) {
          router.push("/sala/" + ack.data.room.code);
        } else {
          setError(ack && ack.error ? ack.error.code : "Falha ao criar a sala.");
        }
      });
    },
    [busy, router]
  );

  const joinRoom = useCallback(() => {
    const code = joinCode.trim().toUpperCase();
    if (!ROOM_CODE_PATTERN.test(code)) {
      setError("Código inválido. Use as 6 letras/números do convite.");
      return;
    }
    setError("");
    router.push("/sala/" + code);
  }, [joinCode, router]);

  return (
    <main className="mx-auto w-full max-w-4xl px-4 py-8">
      <header className="flex flex-wrap items-center gap-3">
        <div>
          <h1 className="font-display text-3xl font-bold text-ivory-50">Salão de jogos</h1>
          <p className="mt-1 text-sm text-ivory-100/70">
            Crie uma mesa para os seus convidados ou entre com um código.
          </p>
        </div>
        <span
          className={
            "ml-auto rounded-full border px-3 py-1 text-xs font-semibold " +
            (connected
              ? "border-brass-500/40 text-ivory-50"
              : "border-brass-500/60 bg-brass-500/10 text-brass-300")
          }
        >
          {connected ? "ao vivo" : "reconectando"}
        </span>
      </header>

      <section className="mt-6 grid gap-4 sm:grid-cols-3" aria-label="Jogos disponíveis">
        {GAME_SLUGS.map((slug) => {
          const meta = GAME_META[slug];
          return (
            <div key={slug} className="card-wood flex flex-col p-5">
              <h2 className="font-display text-lg font-bold text-felt-700">{meta.name}</h2>
              <p className="mt-1 text-xs text-felt-500">
                {meta.minPlayers} a {meta.maxPlayers} jogadores
              </p>
              <ul className="mt-3 space-y-1 text-xs text-felt-500">
                {slug === "forca" && (
                  <>
                    <li>Palavra secreta sorteada no servidor</li>
                    <li>Turnos com tempo e erros limitados</li>
                  </>
                )}
                {slug === "stop" && (
                  <>
                    <li>Letra sorteada e categorias</li>
                    <li>Revisão com desafio por maioria</li>
                  </>
                )}
                {slug === "memoria" && (
                  <>
                    <li>Pares escondidos no centro da mesa</li>
                    <li>Bônus por pares consecutivos</li>
                  </>
                )}
              </ul>
              <button
                type="button"
                className="btn-felt mt-5 w-full"
                disabled={busy || !connected}
                onClick={() => createRoom(slug)}
              >
                Criar sala
              </button>
            </div>
          );
        })}
      </section>

      <section className="card-wood mt-6 p-5" aria-label="Entrar com código">
        <h2 className="font-display text-base font-bold text-felt-700">Entrar com código</h2>
        <div className="mt-3 flex flex-col gap-3 sm:flex-row">
          <input
            className="input-wood max-w-60 uppercase"
            value={joinCode}
            onChange={(event) => setJoinCode(event.target.value.toUpperCase())}
            placeholder="EX: K7M2QX"
            maxLength={6}
            spellCheck={false}
            autoComplete="off"
            aria-label="Código da sala"
          />
          <button
            type="button"
            className="btn-felt"
            disabled={!connected || joinCode.length === 0}
            onClick={joinRoom}
          >
            Entrar na sala
          </button>
        </div>
        <p className="mt-2 text-xs text-felt-500">
          Você poderá jogar se houver lugar livre, ou assistir como espectador.
        </p>
      </section>

      {error.length > 0 && (
        <p role="alert" className="mt-4 rounded-lg bg-brass-500/10 px-3 py-2 text-sm text-brass-300">
          {error}
        </p>
      )}
    </main>
  );
}