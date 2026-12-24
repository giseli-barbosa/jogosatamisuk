// apps/web/src/app/page.tsx
"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useState, type FormEvent } from "react";
import { getMe, ApiError } from "@/lib/api";
import { GAME_META, GAME_SLUGS } from "@jogos/shared";

function extractToken(raw: string): string | null {
  let value = raw.trim();
  if (value.length === 0) return null;
  const marker = "/convite/";
  const idx = value.indexOf(marker);
  if (idx >= 0) value = value.slice(idx + marker.length);
  value = value.split("?")[0].split("#")[0].replace(/\/+$/, "");
  if (!/^[A-Za-z0-9_-]{10,64}$/.test(value)) return null;
  return value;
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
    const token = extractToken(inviteInput);
    if (!token) {
      setError("Cole o link completo do convite ou o código recebido.");
      return;
    }
    router.push(`/convite/${token}`);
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
          Forca, Stop e Memória em tempo real, só para quem foi convidado.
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
          Já tenho conta — entrar
        </Link>

        <div className="my-6 flex items-center gap-3 text-xs text-felt-500">
          <span className="h-px flex-1 bg-wood-700/30" />
          ou use um convite
          <span className="h-px flex-1 bg-wood-700/30" />
        </div>

        <form onSubmit={handleInvite} className="space-y-3">
          <label htmlFor="invite" className="block text-xs font-semibold text-felt-500">
            Link ou código do convite
          </label>
          <input
            id="invite"
            className="input-wood"
            placeholder="https://jogos.atamis.uk/convite/…"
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

        <p className="mt-6 text-center text-[11px] text-felt-500">
          Sem convite? Peça um link ao anfitrião da mesa.
        </p>
      </div>
    </main>
  );
}