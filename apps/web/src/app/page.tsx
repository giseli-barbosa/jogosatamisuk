// apps/web/src/app/page.tsx
"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useState, type FormEvent } from "react";
import { getMe } from "@/lib/api";
import { GAME_META, GAME_SLUGS } from "@jogos/shared";

/** Aceita o link ou o código, tanto de uma sala (6 caracteres) quanto de um convite de acesso. */
function destinationFor(raw: string): string | null {
  const value = raw.trim();
  const room = /(?:^|\/(?:entrar|sala)\/)([A-HJ-NP-Z2-9]{6})\/?(\?assistir=1)?$/i.exec(value);
  if (room) return "/entrar/" + room[1].toUpperCase() + (room[2] ?? "");
  const invite = /(?:^|\/convite\/)([A-Za-z0-9_-]{10,64})\/?(?:[?#].*)?$/.exec(value);
  return invite ? "/convite/" + invite[1] : null;
}

export default function HomePage() {
  const router = useRouter();
  const [checking, setChecking] = useState(true);
  const [inviteInput, setInviteInput] = useState("");
  const [error, setError] = useState("");

  useEffect(() => {
    let alive = true;
    getMe()
      .then((user) => {
        if (!alive) return;
        if (user) {
          router.replace("/salao");
        } else {
          setChecking(false);
        }
      })
      .catch(() => {
        if (alive) setChecking(false);
      });
    return () => {
      alive = false;
    };
  }, [router]);

  function handleInvite(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError("");
    const destination = destinationFor(inviteInput);
    if (!destination) {
      setError("Digite o código de 6 caracteres da sala ou cole o link do convite.");
      return;
    }
    router.push(destination);
  }

  if (checking) {
    return (
      <main className="table-felt grid min-h-dvh place-items-center p-6">
        <div className="card-wood w-full max-w-md p-8 text-center">
          <p className="font-display text-2xl font-bold text-felt-700">Jogos entre amigos</p>
          <p className="mt-3 text-sm text-felt-500">Verificando sua sessão…</p>
        </div>
      </main>
    );
  }

  return (
    <main className="table-felt grid min-h-dvh place-items-center p-6">
      <div className="card-wood w-full max-w-md p-8">
        <p className="text-center text-xs font-semibold uppercase tracking-[0.25em] text-brass-500">
          Mesa privada
        </p>
        <h1 className="mt-2 text-center font-display text-4xl font-bold text-felt-700">
          Jogos entre amigos
        </h1>
        <p className="mt-3 text-center text-sm text-felt-500">
          Forca, Stop e Memória em tempo real, com os seus amigos.
        </p>

        <div className="mt-6 grid grid-cols-3 gap-2">
          {GAME_SLUGS.map((slug) => (
            <div
              key={slug}
              className="rounded-xl border border-wood-700/30 bg-ivory-100 px-2 py-3 text-center"
            >
              <p className="text-xs font-bold text-felt-700">{GAME_META[slug].name}</p>
              <p className="mt-1 text-[10px] text-felt-500">
                {GAME_META[slug].minPlayers} a {GAME_META[slug].maxPlayers} jogadores
              </p>
            </div>
          ))}
        </div>

        <Link
          href="/login"
          className="btn-felt mt-6 block w-full text-center focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brass-500"
        >
          Entrar
        </Link>
        <Link
          href="/cadastro"
          className="mt-2 block w-full rounded-xl border border-felt-700/40 px-4 py-2.5 text-center text-sm font-semibold text-felt-700 transition hover:bg-ivory-100 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brass-500"
        >
          Criar conta
        </Link>

        <div className="my-6 flex items-center gap-3 text-xs text-felt-500">
          <span className="h-px flex-1 bg-wood-700/30" />
          ou use um convite
          <span className="h-px flex-1 bg-wood-700/30" />
        </div>

        <form onSubmit={handleInvite} className="space-y-3">
          <label htmlFor="invite" className="block text-xs font-semibold text-felt-500">
            Código da sala ou link do convite
          </label>
          <input
            id="invite"
            className="input-wood"
            placeholder="Ex.: K7M2QX"
            value={inviteInput}
            onChange={(event) => setInviteInput(event.target.value)}
            autoComplete="off"
            spellCheck={false}
            aria-invalid={error.length > 0}
            aria-describedby={error.length > 0 ? "invite-error" : undefined}
          />
          {error.length > 0 && (
            <p id="invite-error" role="alert" className="text-sm text-brass-500">
              {error}
            </p>
          )}
          <button
            type="submit"
            className="w-full rounded-xl border border-felt-700/40 bg-ivory-100 px-4 py-3 font-semibold text-felt-700 transition hover:bg-ivory-50 active:scale-[0.98] focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brass-500"
          >
            Abrir convite
          </button>
        </form>

      </div>
    </main>
  );
}