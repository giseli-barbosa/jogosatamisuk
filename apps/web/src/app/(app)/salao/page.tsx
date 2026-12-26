// apps/web/src/app/(app)/salao/page.tsx
"use client";

import { useCallback, useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { C2S, GAME_META, GAME_SLUGS, type GameSlug, type RoomSnapshot } from "@jogos/shared";
import { codeText } from "@/lib/messages";
import { getSocket } from "@/lib/socket";

const ROOM_CODE_PATTERN = /^[A-HJ-NP-Z2-9]{6}$/;

export default function SalaoPage() {
  const router = useRouter();
  const [joinCode, setJoinCode] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  /** Jogo pedido por quem ainda está em outra sala. */
  const [blocked, setBlocked] = useState<GameSlug | null>(null);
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
      setBlocked(null);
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
          setError(ack && ack.error ? codeText(ack.error.code) : "Falha ao criar a sala.");
          if (ack?.error?.code === "ALREADY_IN_ROOM") setBlocked(gameSlug);
        }
      });
    },
    [busy, router]
  );

  const joinRoom = useCallback((watch: boolean) => {
    setBlocked(null);
    const code = joinCode.trim().toUpperCase();
    if (!ROOM_CODE_PATTERN.test(code)) {
      setError("Código inválido. Use as 6 letras/números do convite.");
      return;
    }
    setError("");
    router.push("/sala/" + code + (watch ? "?assistir=1" : ""));
  }, [joinCode, router]);

  return (
    <main className="mx-auto w-full max-w-4xl px-4 py-8">
      <header className="flex flex-wrap items-center gap-3">
        <div>
          <h1 className="font-display text-3xl font-bold text-ivory-50">Salão de jogos</h1>
          <p className="mt-1 text-sm text-ivory-100/70">
            Crie uma mesa, ajuste as regras e mande o link para os amigos, ou entre com um código.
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
                Até {meta.maxPlayers} jogadores, ou treino sozinho
              </p>
              <ul className="mt-3 space-y-1 text-xs text-felt-500">
                {slug === "forca" && (
                  <>
                    <li>Cinco níveis, até palavras raras</li>
                    <li>Dica no meio e explicação no fim</li>
                  </>
                )}
                {slug === "stop" && (
                  <>
                    <li>Letra sorteada e categorias</li>
                    <li>Contestação de palavras por votação</li>
                  </>
                )}
                {slug === "memoria" && (
                  <>
                    <li>Cinco níveis, até cartas quase iguais</li>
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
            onClick={() => joinRoom(false)}
          >
            Entrar na sala
          </button>
          <button
            type="button"
            className="rounded-xl border border-felt-700/40 px-4 py-2.5 text-sm font-semibold text-felt-700 transition hover:bg-ivory-100 disabled:opacity-50"
            disabled={!connected || joinCode.length === 0}
            onClick={() => joinRoom(true)}
          >
            Só assistir
          </button>
        </div>
        <p className="mt-2 text-xs text-felt-500">
          Você joga se houver lugar livre. Quem só assiste pode sentar depois.
        </p>
      </section>

      {error.length > 0 && (
        <p role="alert" className="mt-4 rounded-lg bg-brass-500/10 px-3 py-2 text-sm text-brass-300">
          {error}
          {blocked && (
            <button
              type="button"
              className="ml-2 font-bold underline"
              onClick={() => getSocket().emit(C2S.ROOM_LEAVE, {}, () => createRoom(blocked))}
            >
              Sair da outra e criar esta
            </button>
          )}
        </p>
      )}
    </main>
  );
}