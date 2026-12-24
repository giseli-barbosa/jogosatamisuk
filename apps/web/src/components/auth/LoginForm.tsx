"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState, type FormEvent } from "react";
import { ApiError, login } from "@/lib/api";
import { errorText } from "@/lib/messages";
import { withNext } from "@/lib/next";
import { closeSocket } from "@/lib/socket";
import { Field, Notice } from "@/components/ui/Form";
import ConfirmPending from "./ConfirmPending";

export default function LoginForm({ next }: { next: string }) {
  const router = useRouter();
  const [identifier, setIdentifier] = useState("");
  const [password, setPassword] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const [pending, setPending] = useState(false);
  const [error, setError] = useState("");
  const [unconfirmed, setUnconfirmed] = useState(false);

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (pending) return;
    setError("");
    setPending(true);
    try {
      await login(identifier.trim(), password);
      closeSocket();
      router.replace(next);
      router.refresh();
    } catch (err) {
      if (err instanceof ApiError && err.code === "EMAIL_UNVERIFIED") setUnconfirmed(true);
      else setError(errorText(err));
      setPending(false);
    }
  }

  if (unconfirmed) {
    const id = identifier.trim();
    return <ConfirmPending email={id.includes("@") ? id : ""} next={next} />;
  }

  return (
    <form onSubmit={handleSubmit} className="space-y-4">
      <Field
        id="identifier"
        label="E-mail ou nome"
        value={identifier}
        onChange={(event) => setIdentifier(event.target.value)}
        required
        maxLength={254}
        autoComplete="username"
        autoCapitalize="none"
        spellCheck={false}
        autoFocus
        disabled={pending}
      />
      <div className="relative">
        <Field
          id="password"
          label="Senha ou PIN"
          type={showPassword ? "text" : "password"}
          value={password}
          onChange={(event) => setPassword(event.target.value)}
          required
          maxLength={128}
          autoComplete="current-password"
          disabled={pending}
        />
        <button
          type="button"
          onClick={() => setShowPassword((value) => !value)}
          className="absolute bottom-2 right-2 rounded-md px-2 py-1 text-xs font-semibold text-felt-500 hover:text-felt-700 focus-visible:outline focus-visible:outline-2 focus-visible:outline-brass-500"
          aria-pressed={showPassword}
          aria-label="Mostrar senha"
        >
          {showPassword ? "ocultar" : "mostrar"}
        </button>
      </div>

      <Notice error>{error}</Notice>

      <button type="submit" className="btn-felt w-full" disabled={pending}>
        {pending ? "Entrando…" : "Entrar"}
      </button>

      <div className="flex items-center justify-between text-xs text-felt-500">
        <Link href={withNext("/cadastro", next)} className="underline hover:text-felt-700">
          Criar conta
        </Link>
        <Link href="/esqueci-senha" className="underline hover:text-felt-700">
          Esqueci a senha
        </Link>
      </div>
    </form>
  );
}
