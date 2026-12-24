"use client";

import { useCallback, useEffect, useState } from "react";
import { createUserResetLink, listUsers, releaseUser, setUserActive, setUserRole, type AdminUser } from "@/lib/api";
import { copyText } from "@/lib/clipboard";
import { errorText } from "@/lib/messages";
import ConfirmButton from "@/components/ui/ConfirmButton";
import { errorClass, formatDateTime, mutedClass, tagClass, useLoad } from "./useLoad";

export default function UsersTab() {
  const [text, setText] = useState("");
  const [query, setQuery] = useState("");
  const [busy, setBusy] = useState(false);
  const [link, setLink] = useState<{ name: string; url: string; copied: boolean } | null>(null);
  const load = useCallback(() => listUsers(query), [query]);
  const { data, error, setError, reload } = useLoad(load);

  useEffect(() => {
    const timer = window.setTimeout(() => setQuery(text.trim()), 300);
    return () => window.clearTimeout(timer);
  }, [text]);

  async function run(action: () => Promise<void>) {
    setBusy(true);
    setError("");
    try {
      await action();
      await reload();
    } catch (err) {
      setError(errorText(err));
    } finally {
      setBusy(false);
    }
  }

  const resetLink = (user: AdminUser) =>
    run(async () => {
      const { url } = await createUserResetLink(user.id);
      setLink({ name: user.displayName, url, copied: await copyText(url) });
    });

  return (
    <section className="mt-5" aria-label="Usuários">
      <input
        type="search"
        className="input-wood max-w-sm"
        placeholder="Buscar por nome ou e-mail"
        aria-label="Buscar por nome ou e-mail"
        value={text}
        onChange={(event) => setText(event.target.value)}
      />
      {error && <p role="alert" className={errorClass}>{error}</p>}

      {link && (
        <div className="card-wood mt-4 p-4" role="status">
          <p className="text-sm font-bold text-felt-700">Link para {link.name} criar uma nova senha</p>
          <p className="mt-1 text-xs text-felt-500">
            {link.copied ? "Já copiado. " : ""}Envie só para essa pessoa. Vale por 24 horas e funciona uma vez; a senha
            atual continua valendo até lá.
          </p>
          <p className="mt-2 break-all rounded-lg bg-ivory-100 p-2 text-xs text-felt-700">{link.url}</p>
          <button type="button" className="btn-felt mt-3" onClick={() => setLink(null)}>
            Fechar
          </button>
        </div>
      )}

      {!data && !error && <p className={mutedClass}>Carregando usuários.</p>}
      {data && data.total > data.users.length && (
        <p className={mutedClass}>
          Mostrando {data.users.length} de {data.total}. Use a busca para achar os demais.
        </p>
      )}
      {data && data.users.length === 0 && <p className={mutedClass}>Ninguém encontrado.</p>}

      <ul className="mt-4 space-y-2">
        {data?.users.map((user) => (
          <li key={user.id} className="card-wood flex flex-wrap items-center gap-x-4 gap-y-3 p-4">
            <div className="min-w-0 flex-1 basis-56">
              <p className="flex flex-wrap items-center gap-2 text-sm font-bold text-felt-700">
                {user.displayName}
                {user.role === "ADMIN" && <span className={tagClass}>{user.isMaster ? "admin principal" : "admin"}</span>}
                {user.mustVerifyEmail && <span className={tagClass}>aguardando confirmação</span>}
                {!user.isActive && <span className={tagClass}>desativado</span>}
              </p>
              <p className="mt-1 break-all text-xs text-felt-500">
                {user.email ??
                  (user.mustVerifyEmail && user.claimedEmail
                    ? `pediu ${user.claimedEmail}, que já tem conta`
                    : "sem e-mail")}
                {user.email && (user.emailVerifiedAt ? " · confirmado" : " · não confirmado")}
              </p>
              <p className="text-xs text-felt-500">
                Desde {formatDateTime(user.createdAt)} · último acesso {formatDateTime(user.lastSeenAt)}
              </p>
            </div>
            {!user.isMaster && (
              <div className="flex flex-wrap gap-2">
                {user.mustVerifyEmail && (
                  <ConfirmButton
                    label="Liberar entrada"
                    confirmLabel="Liberar sem confirmar o e-mail?"
                    disabled={busy}
                    onConfirm={() => run(() => releaseUser(user.id))}
                  />
                )}
                <ConfirmButton
                  label="Redefinir senha"
                  confirmLabel="Gerar o link?"
                  disabled={busy || !user.isActive}
                  onConfirm={() => resetLink(user)}
                />
                <ConfirmButton
                  label={user.role === "ADMIN" ? "Rebaixar" : "Tornar admin"}
                  confirmLabel={user.role === "ADMIN" ? "Tirar o acesso ao painel?" : "Dar acesso ao painel?"}
                  disabled={busy}
                  onConfirm={() => run(() => setUserRole(user.id, user.role === "ADMIN" ? "PLAYER" : "ADMIN"))}
                />
                <ConfirmButton
                  label={user.isActive ? "Desativar" : "Ativar"}
                  confirmLabel={user.isActive ? "Desativar e desconectar?" : "Ativar de novo?"}
                  disabled={busy}
                  onConfirm={() => run(() => setUserActive(user.id, !user.isActive))}
                />
              </div>
            )}
          </li>
        ))}
      </ul>
    </section>
  );
}
