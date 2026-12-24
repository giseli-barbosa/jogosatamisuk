"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState, type FormEvent } from "react";
import { register } from "@/lib/api";
import { errorText } from "@/lib/messages";
import { withNext } from "@/lib/next";
import { closeSocket } from "@/lib/socket";
import { Field, Notice } from "@/components/ui/Form";

export default function RegisterForm({ next }: { next: string }) {
  const router = useRouter();
  const [displayName, setDisplayName] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [pending, setPending] = useState(false);
  const [error, setError] = useState("");

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (pending) return;
    setError("");
    setPending(true);
    try {
      await register({ displayName: displayName.trim(), email: email.trim(), password });
      closeSocket();
      router.replace(next);
      router.refresh();
    } catch (err) {
      setError(errorText(err));
      setPending(false);
    }
  }

  return (
    <form onSubmit={handleSubmit} className="space-y-4">
      <Field
        id="displayName"
        label="Nome de exibição"
        hint="É como os outros veem você na mesa."
        value={displayName}
        onChange={(event) => setDisplayName(event.target.value)}
        required
        minLength={2}
        maxLength={24}
        autoComplete="nickname"
        autoFocus
        disabled={pending}
      />
      <Field
        id="email"
        label="E-mail"
        type="email"
        value={email}
        onChange={(event) => setEmail(event.target.value)}
        required
        maxLength={254}
        autoComplete="email"
        disabled={pending}
      />
      <Field
        id="password"
        label="Senha"
        hint="Pelo menos 8 caracteres."
        type="password"
        value={password}
        onChange={(event) => setPassword(event.target.value)}
        required
        minLength={8}
        maxLength={128}
        autoComplete="new-password"
        disabled={pending}
      />
      <Notice error>{error}</Notice>
      <button type="submit" className="btn-felt w-full" disabled={pending}>
        {pending ? "Criando…" : "Criar conta e entrar"}
      </button>
      <p className="text-center text-xs text-felt-500">
        Já joga aqui?{" "}
        <Link href={withNext("/login", next)} className="underline hover:text-felt-700">
          Entrar
        </Link>
      </p>
    </form>
  );
}
