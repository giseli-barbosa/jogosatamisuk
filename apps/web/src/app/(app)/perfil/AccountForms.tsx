"use client";

import { useRouter } from "next/navigation";
import { useState, type FormEvent } from "react";
import type { PublicUser } from "@jogos/shared";
import { updateCredentials, updateName, type Account } from "@/lib/api";
import { errorText } from "@/lib/messages";
import { Field, Notice } from "@/components/ui/Form";

function useSubmit() {
  const [pending, setPending] = useState(false);
  const [message, setMessage] = useState<{ text: string; error: boolean } | null>(null);

  async function submit(event: FormEvent, action: () => Promise<void>, success: string) {
    event.preventDefault();
    if (pending) return;
    setPending(true);
    setMessage(null);
    try {
      await action();
      setMessage({ text: success, error: false });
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
  }

  async function saveAccess() {
    await updateCredentials({
      current,
      email: emailChanged ? newEmail : undefined,
      password: password || undefined,
    });
    onChange({ ...account, email: newEmail || null, hasPassword: account.hasPassword || password !== "" });
    setPassword("");
    setCurrent("");
  }

  return (
    <section className="mt-8" aria-label="Minha conta">
      <h2 className="font-display text-lg font-bold text-ivory-50">Minha conta</h2>
      <div className="mt-3 grid items-start gap-3 sm:grid-cols-2">
        <form
          className="card-wood space-y-3 p-4"
          onSubmit={(event) => name.submit(event, saveName, "Nome atualizado.")}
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
          onSubmit={(event) => access.submit(event, saveAccess, "Dados de acesso atualizados.")}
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
            required={account.email !== null || !account.hasPassword}
            maxLength={254}
            autoComplete="email"
            disabled={access.pending}
          />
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
