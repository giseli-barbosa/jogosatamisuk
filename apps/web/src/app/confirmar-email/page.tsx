"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useState, type FormEvent } from "react";
import { ApiError, confirmEmail, describeConfirmation } from "@/lib/api";
import { codeText, errorText } from "@/lib/messages";
import { safeNext } from "@/lib/next";
import { closeSocket } from "@/lib/socket";
import { AuthShell, Field, Notice } from "@/components/ui/Form";

const linkClass = "block text-center text-xs text-felt-500 underline hover:text-felt-700";

export default function ConfirmarEmailPage() {
  const router = useRouter();
  const [token, setToken] = useState<string | null>(null);
  const [name, setName] = useState<string | null>(null);
  const [password, setPassword] = useState("");
  const [pending, setPending] = useState(false);
  const [error, setError] = useState("");
  const [done, setDone] = useState(false);

  // O token vem depois do "#", que o navegador não envia ao servidor.
  useEffect(() => {
    const value = window.location.hash.slice(1);
    setToken(value);
    if (!value) return;
    describeConfirmation(value)
      .then((info) => setName(info.displayName))
      .catch((err) => setError(errorText(err)));
  }, []);

  // Confirma só com a senha: alguns provedores abrem os links sozinhos, e o e-mail pode ter ido
  // para quem não criou a conta.
  async function handleConfirm(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (pending || !token) return;
    setPending(true);
    setError("");
    try {
      const { signedIn } = await confirmEmail(token, password);
      if (signedIn) {
        closeSocket();
        router.replace(safeNext(new URLSearchParams(window.location.search).get("next") ?? undefined));
        router.refresh();
        return;
      }
      window.history.replaceState(null, "", window.location.pathname);
      setDone(true);
    } catch (err) {
      if (err instanceof ApiError && err.code === "BAD_CREDENTIALS") setError("Senha ou PIN incorretos.");
      else {
        setError(errorText(err));
        if (err instanceof ApiError && err.code === "CONFIRM_INVALID") setName(null);
      }
    }
    setPending(false);
  }

  return (
    <AuthShell title="Confirmar e-mail">
      {done && <Notice>E-mail confirmado. Ele já vale na sua conta.</Notice>}
      {token === "" && !done && <Notice error>{codeText("CONFIRM_INVALID")}</Notice>}
      {name !== null && !done ? (
        <form onSubmit={handleConfirm} className="space-y-4">
          <p className="text-sm text-felt-700">
            Conta: <b>{name}</b>
          </p>
          <Field
            id="password"
            label="Senha ou PIN da conta"
            type="password"
            value={password}
            onChange={(event) => setPassword(event.target.value)}
            required
            maxLength={128}
            autoComplete="current-password"
            autoFocus
            disabled={pending}
          />
          <Notice error>{error}</Notice>
          <button type="submit" className="btn-felt w-full" disabled={pending}>
            {pending ? "Confirmando…" : "Confirmar meu e-mail"}
          </button>
          <p className="text-center text-xs text-felt-500">
            Não criou esta conta? Feche a página: sem a senha, ela não é ativada.
          </p>
          <Link href="/esqueci-senha" className={linkClass}>
            Esqueci a senha
          </Link>
        </form>
      ) : (
        <Notice error>{error}</Notice>
      )}
      <Link href={done ? "/perfil" : "/login"} className={linkClass}>
        {done ? "Ir para o perfil" : "Ir para entrar"}
      </Link>
    </AuthShell>
  );
}
