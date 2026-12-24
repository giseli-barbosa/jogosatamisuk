"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState, type FormEvent, type ReactNode } from "react";
import { redeemInvite, register, type NewAccount } from "@/lib/api";
import { errorText } from "@/lib/messages";
import { withNext } from "@/lib/next";
import { closeSocket } from "@/lib/socket";
import { Field, Notice } from "@/components/ui/Form";
import ConfirmPending from "./ConfirmPending";

export default function RegisterForm({ next, invite, children }: {
  next: string;
  /** Preenchido quando a pessoa chegou por um convite de acesso. */
  invite?: { token: string; avatarId: string };
  children?: ReactNode;
}) {
  const router = useRouter();
  const [displayName, setDisplayName] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [pending, setPending] = useState(false);
  const [error, setError] = useState("");
  const [created, setCreated] = useState<NewAccount | null>(null);

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (pending) return;
    setError("");
    setPending(true);
    try {
      const input = { displayName: displayName.trim(), email: email.trim(), password };
      const account = await (invite ? redeemInvite({ ...input, ...invite }) : register({ ...input, next }));
      if (account.confirmEmail) {
        setCreated(account);
        return;
      }
      closeSocket();
      router.replace(next);
      router.refresh();
    } catch (err) {
      setError(errorText(err));
      setPending(false);
    }
  }

  if (created) return <ConfirmPending email={email.trim()} next={next} sent={created.emailSent} />;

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
        hint="Você vai receber um link para confirmar."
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
      {children}
      <Notice error>{error}</Notice>
      <button type="submit" className="btn-felt w-full" disabled={pending}>
        {pending ? "Criando…" : "Criar conta"}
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
