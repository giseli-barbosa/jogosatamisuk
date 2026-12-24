"use client";

import Link from "next/link";
import { useState, type FormEvent } from "react";
import { forgotPassword } from "@/lib/api";
import { errorText } from "@/lib/messages";
import { AuthShell, Field, Notice } from "@/components/ui/Form";

export default function EsqueciSenhaPage() {
  const [email, setEmail] = useState("");
  const [pending, setPending] = useState(false);
  const [error, setError] = useState("");
  const [sent, setSent] = useState<{ emailEnabled: boolean } | null>(null);

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (pending) return;
    setPending(true);
    setError("");
    try {
      setSent(await forgotPassword(email.trim()));
    } catch (err) {
      setError(errorText(err));
    } finally {
      setPending(false);
    }
  }

  return (
    <AuthShell title="Esqueci a senha">
      {sent ? (
        <Notice>
          {sent.emailEnabled
            ? "Se este e-mail tiver uma conta, você vai receber um link para criar uma nova senha. Veja também o spam."
            : "O envio de e-mails ainda não está ativo. Peça ao administrador um link para criar uma nova senha."}
        </Notice>
      ) : (
        <form onSubmit={handleSubmit} className="space-y-4">
          <Field
            id="email"
            label="E-mail da conta"
            hint="Sem e-mail cadastrado? Peça um link ao administrador."
            type="email"
            value={email}
            onChange={(event) => setEmail(event.target.value)}
            required
            autoComplete="email"
            autoFocus
            disabled={pending}
          />
          <Notice error>{error}</Notice>
          <button type="submit" className="btn-felt w-full" disabled={pending}>
            {pending ? "Enviando…" : "Receber o link"}
          </button>
        </form>
      )}
      <Link href="/login" className="block text-center text-xs text-felt-500 underline hover:text-felt-700">
        Voltar para entrar
      </Link>
    </AuthShell>
  );
}
