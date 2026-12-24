"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import { confirmEmail } from "@/lib/api";
import { codeText, errorText } from "@/lib/messages";
import { safeNext } from "@/lib/next";
import { closeSocket } from "@/lib/socket";
import { AuthShell, Notice } from "@/components/ui/Form";

export default function ConfirmarEmailPage() {
  const router = useRouter();
  const [token, setToken] = useState<string | null>(null);
  const [pending, setPending] = useState(false);
  const [error, setError] = useState("");
  const [done, setDone] = useState(false);

  // O token vem depois do "#", que o navegador não envia ao servidor.
  useEffect(() => {
    setToken(window.location.hash.slice(1));
  }, []);

  // Confirma só no clique: alguns provedores abrem os links sozinhos para verificá-los.
  async function handleConfirm() {
    if (pending || !token) return;
    setPending(true);
    setError("");
    try {
      const { signedIn } = await confirmEmail(token);
      if (signedIn) {
        closeSocket();
        router.replace(safeNext(new URLSearchParams(window.location.search).get("next") ?? undefined));
        router.refresh();
        return;
      }
      window.history.replaceState(null, "", window.location.pathname);
      setDone(true);
    } catch (err) {
      setError(errorText(err));
    }
    setPending(false);
  }

  return (
    <AuthShell title="Confirmar e-mail">
      {done && <Notice>E-mail confirmado. Ele já vale na sua conta.</Notice>}
      {token === "" && !done && <Notice error>{codeText("CONFIRM_INVALID")}</Notice>}
      <Notice error>{error}</Notice>
      {token && !done && !error && (
        <button type="button" className="btn-felt w-full" onClick={handleConfirm} disabled={pending}>
          {pending ? "Confirmando…" : "Confirmar meu e-mail"}
        </button>
      )}
      <Link
        href={done ? "/perfil" : "/login"}
        className="block text-center text-xs text-felt-500 underline hover:text-felt-700"
      >
        {done ? "Ir para o perfil" : "Ir para entrar"}
      </Link>
    </AuthShell>
  );
}
