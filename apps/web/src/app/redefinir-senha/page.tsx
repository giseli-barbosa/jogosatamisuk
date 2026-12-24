"use client";

import Link from "next/link";
import { useEffect, useState, type FormEvent } from "react";
import { resetPassword } from "@/lib/api";
import { codeText, errorText } from "@/lib/messages";
import { closeSocket } from "@/lib/socket";
import { AuthShell, Field, Notice } from "@/components/ui/Form";

export default function RedefinirSenhaPage() {
  const [token, setToken] = useState<string | null>(null);
  const [password, setPassword] = useState("");
  const [pending, setPending] = useState(false);
  const [error, setError] = useState("");
  const [done, setDone] = useState(false);

  // O token vem depois do "#", que o navegador não envia ao servidor.
  useEffect(() => {
    setToken(window.location.hash.slice(1));
  }, []);

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (pending || !token) return;
    setPending(true);
    setError("");
    try {
      await resetPassword(token, password);
      closeSocket();
      window.history.replaceState(null, "", window.location.pathname);
      setDone(true);
    } catch (err) {
      setError(errorText(err));
    } finally {
      setPending(false);
    }
  }

  return (
    <AuthShell title="Criar nova senha">
      {done && <Notice>Senha trocada. Entre com ela, usando o seu e-mail ou o seu nome.</Notice>}
      {token === "" && !done && <Notice error>{codeText("RESET_INVALID")}</Notice>}
      {token && !done && (
        <form onSubmit={handleSubmit} className="space-y-4">
          <Field
            id="password"
            label="Nova senha"
            hint="Pelo menos 8 caracteres. Os outros aparelhos precisarão entrar de novo."
            type="password"
            value={password}
            onChange={(event) => setPassword(event.target.value)}
            required
            minLength={8}
            maxLength={128}
            autoComplete="new-password"
            autoFocus
            disabled={pending}
          />
          <Notice error>{error}</Notice>
          <button type="submit" className="btn-felt w-full" disabled={pending}>
            {pending ? "Salvando…" : "Salvar nova senha"}
          </button>
        </form>
      )}
      <Link href="/login" className="block text-center text-xs text-felt-500 underline hover:text-felt-700">
        Ir para entrar
      </Link>
    </AuthShell>
  );
}
