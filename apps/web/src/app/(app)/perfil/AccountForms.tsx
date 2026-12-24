"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";
import type { PublicUser } from "@jogos/shared";
import { resendConfirmation, updateCredentials, updateName, type Account } from "@/lib/api";
import { errorText } from "@/lib/messages";
import { Field, Notice } from "@/components/ui/Form";

function useSubmit() {
  const [pending, setPending] = useState(false);
  const [message, setMessage] = useState<{ text: string; error: boolean } | null>(null);

  async function submit(event: { preventDefault: () => void }, action: () => Promise<string>) {
    event.preventDefault();
    if (pending) return;
    setPending(true);
    setMessage(null);
    try {
      setMessage({ text: await action(), error: false });
    } catch (err) {
      setMessage({ text: errorText(err), error: true });
    } finally {
      setPending(false);
    }
  }

  return { pending, message, submit };
}

export default function AccountForms({ user, account, onChange, onRename }: {
  user: PublicUser;
  account: Account;
  onChange: (account: Account) => void;
  onRename: (user: PublicUser) => void;
}) {
  const router = useRouter();
  const [displayName, setDisplayName] = useState(user.displayName);
  const [email, setEmail] = useState(account.email ?? "");
  const [password, setPassword] = useState("");
  const [current, setCurrent] = useState("");
  const name = useSubmit();
  const access = useSubmit();

  const newEmail = email.trim().toLowerCase();
  const emailChanged = newEmail !== (account.email ?? "");
  const secret = account.hasPassword ? "Senha atual" : "PIN atual";

  async function saveName() {
    onRename(await updateName(displayName.trim()));
    router.refresh();
    return "Nome atualizado.";
  }

  async function confirmCurrent() {
    await resendConfirmation(account.email as string, "/perfil");
    return `Se ainda faltar confirmar, um link chega em ${account.email}. Dá para pedir até 3 por hora.`;
  }

  async function saveAccess() {
    const saved = await updateCredentials({
      current,
      email: emailChanged ? newEmail : undefined,
      password: password || undefined,
    });
    onChange({
      ...account,
      email: saved.email,
      emailVerified: account.emailVerified && saved.email === account.email,
      hasPassword: saved.hasPassword,
    });
    setPassword("");
    setCurrent("");
    if (!saved.pendingEmail) return "Dados de acesso atualizados.";
    setEmail(saved.email ?? "");
    return saved.emailSent
      ? `Enviamos uma mensagem para ${saved.pendingEmail}. O novo e-mail passa a valer quando você confirmar.`
      : "O e-mail não mudou: não conseguimos enviar a confirmação. Tente de novo daqui a pouco.";
  }

  return (
    <section className="mt-8" aria-label="Minha conta">
      <h2 className="font-display text-lg font-bold text-ivory-50">Minha conta</h2>
      <div className="mt-3 grid items-start gap-3 sm:grid-cols-2">
        <form
          className="card-wood space-y-3 p-4"
          onSubmit={(event) => name.submit(event, saveName)}
        >
          <Field
            id="displayName"
            label="Nome de exibição"
            hint={account.isMaster ? "O nome do administrador principal é definido no servidor." : undefined}
            value={displayName}
            onChange={(event) => setDisplayName(event.target.value)}
            required
            minLength={2}
            maxLength={24}
            autoComplete="nickname"
            disabled={name.pending || account.isMaster}
          />
          <Notice error={name.message?.error}>{name.message?.text}</Notice>
          <button
            type="submit"
            className="btn-felt"
            disabled={name.pending || account.isMaster || displayName.trim() === user.displayName}
          >
            Salvar nome
          </button>
        </form>

        <form
          className="card-wood space-y-3 p-4"
          onSubmit={(event) => access.submit(event, saveAccess)}
        >
          {!account.hasPassword && (
            <Notice>
              Você entra com nome e PIN. Acrescente e-mail e senha para poder recuperar o acesso.
              {account.isMaster ? "" : " Depois disso, a senha substitui o PIN."}
            </Notice>
          )}
          <Field
            id="email"
            label="E-mail"
            type="email"
            value={email}
            onChange={(event) => setEmail(event.target.value)}
            hint={account.email && !account.emailVerified ? "Este e-mail ainda não foi confirmado." : undefined}
            required={account.email !== null || !account.hasPassword}
            maxLength={254}
            autoComplete="email"
            disabled={access.pending}
          />
          {account.email && !account.emailVerified && !emailChanged && (
            <button
              type="button"
              className="text-xs text-felt-500 underline hover:text-felt-700"
              disabled={access.pending}
              onClick={(event) => access.submit(event, confirmCurrent)}
            >
              Receber o link de confirmação
            </button>
          )}
          <Field
            id="newPassword"
            label="Nova senha"
            hint={
              account.hasPassword
                ? "Deixe em branco para manter a atual. Ao trocar, os outros aparelhos saem da conta."
                : "Pelo menos 8 caracteres."
            }
            type="password"
            value={password}
            onChange={(event) => setPassword(event.target.value)}
            required={!account.hasPassword}
            minLength={8}
            maxLength={128}
            autoComplete="new-password"
            disabled={access.pending}
          />
          <Field
            id="current"
            label={secret}
            type="password"
            value={current}
            onChange={(event) => setCurrent(event.target.value)}
            required
            maxLength={128}
            autoComplete="current-password"
            disabled={access.pending}
          />
          <Notice error={access.message?.error}>{access.message?.text}</Notice>
          <button type="submit" className="btn-felt" disabled={access.pending || (!emailChanged && password === "")}>
            Salvar acesso
          </button>
        </form>
      </div>
    </section>
  );
}
