// apps/web/src/app/convite/[token]/page.tsx
"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { use, useEffect, useState, type FormEvent } from "react";
import { ApiError, getMe, redeemInvite } from "@/lib/api";
import { closeSocket } from "@/lib/socket";

const AVATARS = ["pawn-01", "pawn-02", "pawn-03", "pawn-04", "pawn-05", "pawn-06"];

function messageFor(err: unknown): string {
  if (err instanceof ApiError) {
    if (err.code === "INVITE_INVALID") return "Convite inválido, expirado ou esgotado.";
    if (err.code === "NAME_TAKEN") return "Este nome já está em uso. Escolha outro.";
    if (err.code === "BAD_NAME") return "O nome deve ter de 2 a 24 caracteres.";
    if (err.code === "BAD_PIN") return "O PIN deve ter de 4 a 12 caracteres.";
    if (err.code === "RATE_LIMITED") return "Muitas tentativas. Aguarde um momento.";
    if (err.code === "NETWORK") return "Sem conexão com o servidor. Tente novamente.";
    return err.message || "Não foi possível usar o convite.";
  }
  return "Erro inesperado. Tente novamente.";
}

export default function ConvitePage({ params }: { params: Promise<{ token: string }> }) {
  const { token } = use(params);
  const router = useRouter();

  const [displayName, setDisplayName] = useState("");
  const [pin, setPin] = useState("");
  const [avatarId, setAvatarId] = useState(AVATARS[0]);
  const [pending, setPending] = useState(false);
  const [error, setError] = useState("");

  useEffect(() => {
    let alive = true;
    getMe()
      .then((user) => {
        if (!alive) return;
        if (user) router.replace("/salao");
      })
      .catch(() => undefined);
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
      await redeemInvite({ token, displayName: displayName.trim(), pin, avatarId });
      closeSocket();
      router.replace("/salao");
      router.refresh();
    } catch (err) {
      setError(messageFor(err));
      setPending(false);
    }
  }

  return (
    <main className="table-felt grid min-h-dvh place-items-center p-6">
      <form onSubmit={handleSubmit} className="card-wood w-full max-w-md space-y-5 p-6 sm:p-8">
        <div>
          <p className="text-xs font-semibold uppercase tracking-[0.25em] text-brass-500">
            Convite recebido
          </p>
          <h1 className="mt-1 font-display text-2xl font-bold text-felt-700">Entrar na mesa</h1>
          <p className="mt-1 text-xs text-felt-500">
            Escolha um nome e um PIN. Eles serão a sua identidade na sala.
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
            disabled={pending}
            aria-invalid={error.length > 0}
          />
        </div>

        <div className="space-y-1">
          <label htmlFor="pin" className="block text-xs font-semibold text-felt-500">
            PIN secreto
          </label>
          <input
            id="pin"
            className="input-wood"
            type="password"
            value={pin}
            onChange={(event) => setPin(event.target.value)}
            required
            minLength={4}
            maxLength={12}
            autoComplete="new-password"
            inputMode="numeric"
            disabled={pending}
            aria-invalid={error.length > 0}
          />
        </div>

        <div className="space-y-1">
          <span className="block text-xs font-semibold text-felt-500">Avatar</span>
          <div className="grid grid-cols-6 gap-2" role="radiogroup" aria-label="Escolha de avatar">
            {AVATARS.map((avatar) => {
              const active = avatar === avatarId;
              return (
                <button
                  key={avatar}
                  type="button"
                  role="radio"
                  aria-checked={active}
                  disabled={pending}
                  onClick={() => setAvatarId(avatar)}
                  className={
                    "grid aspect-square place-items-center rounded-xl border-2 font-display text-sm font-bold transition focus-visible:outline focus-visible:outline-2 focus-visible:outline-brass-500 " +
                    (active
                      ? "border-brass-500 bg-ivory-100 text-felt-700"
                      : "border-transparent bg-ivory-100/60 text-felt-500 hover:border-wood-700/40")
                  }
                >
                  {avatar.slice(-2)}
                </button>
              );
            })}
          </div>
        </div>

        {error.length > 0 && (
          <p role="alert" className="rounded-lg bg-brass-500/10 px-3 py-2 text-sm text-brass-500">
            {error}
          </p>
        )}

        <button type="submit" className="btn-felt w-full" disabled={pending}>
          {pending ? "Entrando" : "Aceitar convite e entrar"}
        </button>

        <p className="text-center text-xs text-felt-500">
          Já tem conta?{" "}
          <Link href="/login" className="underline hover:text-felt-700">
            Entrar
          </Link>
        </p>
      </form>
    </main>
  );
}