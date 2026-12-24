"use client";

import { useState, type FormEvent } from "react";
import { resendConfirmation } from "@/lib/api";
import { errorText } from "@/lib/messages";
import { Field, Notice } from "@/components/ui/Form";

/** Mostrado quando a conta existe, mas o e-mail ainda não foi confirmado. */
export default function ConfirmPending({ email: initial, next, sent }: {
  email: string;
  next: string;
  /** true: acabamos de enviar; false: o envio falhou; undefined: a pessoa tentou entrar sem confirmar. */
  sent?: boolean;
}) {
  const [email, setEmail] = useState(initial);
  const [pending, setPending] = useState(false);
  const [error, setError] = useState("");
  const [resent, setResent] = useState(false);

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (pending) return;
    setPending(true);
    setError("");
    try {
      await resendConfirmation(email.trim(), next);
      setResent(true);
    } catch (err) {
      setError(errorText(err));
    } finally {
      setPending(false);
    }
  }

  return (
    <form onSubmit={handleSubmit} className="space-y-4">
      {sent === true && (
        <Notice>
          Conta criada. Enviamos uma mensagem para <b>{initial}</b>: siga o que ela diz para confirmar o e-mail e
          entrar. Veja também o spam.
        </Notice>
      )}
      {sent === false && (
        <Notice error>
          A conta foi criada, mas não conseguimos enviar o e-mail de confirmação. Tente reenviar daqui a pouco.
        </Notice>
      )}
      {sent === undefined && (
        <Notice error>Falta confirmar o seu e-mail. Abra o link que enviamos ou peça outro.</Notice>
      )}
      {initial === "" && (
        <Field
          id="confirmEmail"
          label="E-mail da conta"
          type="email"
          value={email}
          onChange={(event) => setEmail(event.target.value)}
          required
          maxLength={254}
          autoComplete="email"
          disabled={pending}
        />
      )}
      {resent && <Notice>Pedido recebido. Se a conta ainda precisar de confirmação, o link chega em instantes. Se não chegar, tente de novo mais tarde.</Notice>}
      <Notice error>{error}</Notice>
      <button type="submit" className="btn-felt w-full" disabled={pending || resent}>
        {pending ? "Enviando…" : "Reenviar o link"}
      </button>
    </form>
  );
}
