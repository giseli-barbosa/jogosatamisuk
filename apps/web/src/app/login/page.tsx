// apps/web/src/app/login/page.tsx
"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useState, type FormEvent } from "react";
import { login, getMe, ApiError } from "@/lib/api";
import { closeSocket } from "@/lib/socket";

function messageFor(err: unknown): string {
  if (err instanceof ApiError) {
    if (err.code === "BAD_CREDENTIALS") return "Nome ou PIN incorretos.";
    if (err.code === "RATE_LIMITED") return "Muitas tentativas. Aguarde um minuto.";
    if (err.code === "INVALID_BODY") return "Preencha nome e PIN corretamente.";
    if (err.code === "NETWORK") return "Sem conexão com o servidor. Tente novamente.";
    return err.message || "Não foi possível entrar.";
  }
  return "Erro inesperado. Tente novamente.";
}

export default function LoginPage() {
  const router = useRouter();
  const [checking, setChecking] = useState(true);
  const [displayName, setDisplayName] = useState("");
  const [pin, setPin] = useState("");
  const [showPin, setShowPin] = useState(false);
  const [pending, setPending] = useState(false);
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

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (pending) return;
    setError("");
    setPending(true);
    try {
      await login(displayName.trim(), pin);
      closeSocket();
      router.replace("/salao");
      router.refresh();
    } catch (err) {
      setError(messageFor(err));
      setPending(false);
    }
  }

  if (checking) {
    return (
      <main className="table-felt grid min-h-dvh place-items-center p-6">
        <div className="card-wood w-full max-w-sm p-6 text-center">
          <p className="font-display text-xl font-bold text-felt-700">Entrar</p>
          <p className="mt-2 text-sm text-felt-500">Verificando sua sessão…</p>
        </div>
      </main>
    );
  }

  return (
    <main className="table-felt grid min-h-dvh place-items-center p-6">
      <form onSubmit={handleSubmit} className="card-wood w-full max-w-sm space-y-4 p-6">
        <div>
          <p className="text-xs font-semibold uppercase tracking-[0.25em] text-brass-500">
            Jogos entre amigos
          </p>
          <h1 className="mt-1 font-display text-2xl font-bold text-felt-700">Sentar à mesa</h1>
          <p className="mt-1 text-xs text-felt-500">
            Use o nome e o PIN definidos quando você aceitou o convite.
          </p>
        </div>

        <div className="space-y-1">
          <label htmlFor="displayName" className="block text-xs font-semibold text-felt-500">
            Seu nome
          </label>
          <input
            id="displayName"
            className="input-wood"
            value={displayName}
            onChange={(event) => setDisplayName(event.target.value)}
            required
            minLength={2}
            maxLength={24}
            autoComplete="username"
            autoFocus
            spellCheck={false}
            disabled={pending}
            aria-invalid={error.length > 0}
          />
        </div>

        <div className="space-y-1">
          <label htmlFor="pin" className="block text-xs font-semibold text-felt-500">
            PIN
          </label>
          <div className="relative">
            <input
              id="pin"
              className="input-wood pr-16"
              type={showPin ? "text" : "password"}
              value={pin}
              onChange={(event) => setPin(event.target.value)}
              required
              minLength={4}
              maxLength={12}
              autoComplete="current-password"
              inputMode="numeric"
              disabled={pending}
              aria-invalid={error.length > 0}
            />
            <button
              type="button"
              onClick={() => setShowPin((value) => !value)}
              className="absolute right-2 top-1/2 -translate-y-1/2 rounded-md px-2 py-1 text-xs font-semibold text-felt-500 hover:text-felt-700 focus-visible:outline focus-visible:outline-2 focus-visible:outline-brass-500"
              aria-pressed={showPin}
            >
              {showPin ? "ocultar" : "mostrar"}
            </button>
          </div>
        </div>

        {error.length > 0 && (
          <p role="alert" className="rounded-lg bg-brass-500/10 px-3 py-2 text-sm text-brass-500">
            {error}
          </p>
        )}

        <button type="submit" className="btn-felt w-full" disabled={pending}>
          {pending ? "Entrando…" : "Entrar"}
        </button>

        <div className="flex items-center justify-between text-xs text-felt-500">
          <Link href="/" className="underline hover:text-felt-700">
            Voltar
          </Link>
          <Link href="/" className="underline hover:text-felt-700">
            Tenho um convite
          </Link>
        </div>
      </form>
    </main>
  );
}