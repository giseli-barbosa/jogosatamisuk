// apps/web/src/app/(app)/admin/AdminClient.tsx
"use client";

import { useCallback, useEffect, useState, type FormEvent } from "react";
import {
  ApiError,
  createInvite,
  listInvites,
  listUsers,
  revokeInvite,
  type AdminUser,
  type Invite,
} from "@/lib/api";

type TabId = "convites" | "usuarios";

const HOUR_OPTIONS = [24, 48, 72, 168, 720];

function copyText(text: string): boolean {
  if (navigator.clipboard) {
    void navigator.clipboard.writeText(text).catch(() => undefined);
    return true;
  }
  try {
    const area = document.createElement("textarea");
    area.value = text;
    area.style.position = "fixed";
    area.style.opacity = "0";
    document.body.appendChild(area);
    area.select();
    const ok = document.execCommand("copy");
    document.body.removeChild(area);
    return ok;
  } catch {
    return false;
  }
}

function formatDate(value: string | null): string {
  if (!value) return "sem expiração";
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return "sem expiração";
  return date.toLocaleDateString("pt-BR") + " " + date.toLocaleTimeString("pt-BR", { hour: "2-digit", minute: "2-digit" });
}

function errorMessage(err: unknown): string {
  if (err instanceof ApiError) {
    if (err.code === "UNAUTHORIZED") return "Sessão expirada. Entre novamente.";
    if (err.code === "FORBIDDEN") return "Você não tem permissão para isso.";
    if (err.code === "INVALID_BODY") return "Dados inválidos. Verifique o formulário.";
    if (err.code === "RATE_LIMITED") return "Muitas requisições. Aguarde.";
    return err.message || "Ocorreu um erro.";
  }
  return "Ocorreu um erro inesperado.";
}

export default function AdminClient() {
  const [tab, setTab] = useState<TabId>("convites");
  const [invites, setInvites] = useState<Invite[]>([]);
  const [users, setUsers] = useState<AdminUser[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [creating, setCreating] = useState(false);
  const [label, setLabel] = useState("");
  const [maxUses, setMaxUses] = useState(1);
  const [hours, setHours] = useState(72);
  const [lastUrl, setLastUrl] = useState("");
  const [revokingId, setRevokingId] = useState<string | null>(null);
  const [copiedId, setCopiedId] = useState<string | null>(null);

  const load = useCallback(async () => {
    setLoading(true);
    setError("");
    try {
      const inviteList = await listInvites();
      const userList = await listUsers();
      setInvites(inviteList);
      setUsers(userList);
    } catch (err) {
      setError(errorMessage(err));
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  async function handleCreate(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (creating) return;
    setCreating(true);
    setError("");
    try {
      const input: { label?: string; maxUses: number; hours: number } = { maxUses, hours };
      if (label.trim().length > 0) input.label = label.trim();
      const result = await createInvite(input);
      setLastUrl(result.url);
      setLabel("");
      setMaxUses(1);
      await load();
    } catch (err) {
      setError(errorMessage(err));
    } finally {
      setCreating(false);
    }
  }

  async function handleRevoke(inviteId: string) {
    if (revokingId) return;
    setRevokingId(inviteId);
    setError("");
    try {
      await revokeInvite(inviteId);
      await load();
    } catch (err) {
      setError(errorMessage(err));
    } finally {
      setRevokingId(null);
    }
  }

  function inviteUrl(invite: Invite): string {
    if (typeof window === "undefined") return "/convite/" + invite.token;
    return window.location.origin + "/convite/" + invite.token;
  }

  function handleCopy(invite: Invite) {
    const ok = copyText(inviteUrl(invite));
    if (ok) {
      setCopiedId(invite.id);
      window.setTimeout(() => setCopiedId(null), 1600);
    }
  }

  return (
    <main className="mx-auto w-full max-w-3xl px-4 py-8">
      <header className="flex flex-wrap items-center gap-3">
        <div>
          <h1 className="font-display text-3xl font-bold text-ivory-50">Administração</h1>
          <p className="mt-1 text-sm text-ivory-100/70">Convites de acesso e jogadores da plataforma.</p>
        </div>
        <div className="ml-auto flex rounded-full border border-brass-500/40 p-1">
          <button
            type="button"
            onClick={() => setTab("convites")}
            aria-pressed={tab === "convites"}
            className={
              "rounded-full px-4 py-1.5 text-sm font-semibold transition " +
              (tab === "convites" ? "bg-brass-500 text-felt-900" : "text-ivory-100 hover:bg-felt-700")
            }
          >
            Convites
          </button>
          <button
            type="button"
            onClick={() => setTab("usuarios")}
            aria-pressed={tab === "usuarios"}
            className={
              "rounded-full px-4 py-1.5 text-sm font-semibold transition " +
              (tab === "usuarios" ? "bg-brass-500 text-felt-900" : "text-ivory-100 hover:bg-felt-700")
            }
          >
            Usuários
          </button>
        </div>
      </header>

      {error.length > 0 && (
        <p role="alert" className="mt-4 rounded-lg bg-brass-500/10 px-3 py-2 text-sm text-brass-300">
          {error}
        </p>
      )}

      {loading && <p className="mt-6 text-sm text-ivory-100/70">Carregando dados.</p>}

      {!loading && tab === "convites" && (
        <section className="mt-6 space-y-5">
          <form onSubmit={handleCreate} className="card-wood p-5" aria-label="Criar convite">
            <h2 className="font-display text-base font-bold text-felt-700">Novo convite</h2>
            <div className="mt-3 grid gap-3 sm:grid-cols-4">
              <label className="text-xs font-semibold text-felt-500 sm:col-span-2">
                Rótulo
                <input
                  className="input-wood mt-1"
                  value={label}
                  onChange={(event) => setLabel(event.target.value)}
                  placeholder="Ex.: Tio João"
                  maxLength={40}
                  disabled={creating}
                />
              </label>
              <label className="text-xs font-semibold text-felt-500">
                Usos
                <input
                  className="input-wood mt-1"
                  type="number"
                  min={1}
                  max={50}
                  value={maxUses}
                  onChange={(event) => setMaxUses(Number(event.target.value))}
                  disabled={creating}
                />
              </label>
              <label className="text-xs font-semibold text-felt-500">
                Expira em
                <select
                  className="input-wood mt-1"
                  value={hours}
                  onChange={(event) => setHours(Number(event.target.value))}
                  disabled={creating}
                >
                  {HOUR_OPTIONS.map((option) => (
                    <option key={option} value={option}>
                      {option}h
                    </option>
                  ))}
                </select>
              </label>
            </div>
            <button type="submit" className="btn-felt mt-4" disabled={creating}>
              {creating ? "Gerando convite" : "Gerar convite"}
            </button>
          </form>

          {lastUrl.length > 0 && (
            <div className="card-wood p-4">
              <p className="text-xs font-semibold uppercase tracking-wide text-brass-500">Link criado</p>
              <p className="mt-1 break-all text-sm text-felt-700">{lastUrl}</p>
              <button
                type="button"
                className="btn-felt mt-3"
                onClick={() => {
                  copyText(lastUrl);
                }}
              >
                Copiar link
              </button>
            </div>
          )}

          <ul className="space-y-3" aria-label="Convites existentes">
            {invites.length === 0 && (
              <li className="card-wood p-4 text-sm text-felt-500">Nenhum convite criado ainda.</li>
            )}
            {invites.map((invite) => {
              const revoked = invite.revokedAt !== null;
              const expired = invite.expiresAt !== null && new Date(invite.expiresAt).getTime() < Date.now();
              const exhausted = invite.usesCount >= invite.maxUses;
              const inactive = revoked || expired || exhausted;
              return (
                <li key={invite.id} className="card-wood p-4">
                  <div className="flex flex-wrap items-center gap-2">
                    <p className="text-sm font-bold text-felt-700">
                      {invite.label ? invite.label : "(sem rótulo)"}
                    </p>
                    <span className="rounded-full bg-ivory-100 px-2 py-0.5 text-[11px] font-semibold text-felt-500">
                      usos {invite.usesCount}/{invite.maxUses}
                    </span>
                    <span className="rounded-full bg-ivory-100 px-2 py-0.5 text-[11px] font-semibold text-felt-500">
                      {invite.redemptions.length} resgatado(s)
                    </span>
                    {revoked && <span className="rounded-full bg-brass-500/15 px-2 py-0.5 text-[11px] font-bold text-brass-500">revogado</span>}
                    {!revoked && expired && <span className="rounded-full bg-brass-500/15 px-2 py-0.5 text-[11px] font-bold text-brass-500">expirado</span>}
                    {!revoked && !expired && exhausted && (
                      <span className="rounded-full bg-brass-500/15 px-2 py-0.5 text-[11px] font-bold text-brass-500">esgotado</span>
                    )}
                  </div>
                  <p className="mt-1 text-xs text-felt-500">Expira: {formatDate(invite.expiresAt)}</p>
                  <div className="mt-3 flex flex-wrap gap-2">
                    <button
                      type="button"
                      className="btn-felt"
                      disabled={inactive}
                      onClick={() => handleCopy(invite)}
                    >
                      {copiedId === invite.id ? "Copiado" : "Copiar link"}
                    </button>
                    <button
                      type="button"
                      className="rounded-xl border border-wood-700/40 px-4 py-2.5 text-sm font-semibold text-felt-700 transition hover:bg-ivory-100 disabled:opacity-50"
                      disabled={revoked || revokingId === invite.id}
                      onClick={() => handleRevoke(invite.id)}
                    >
                      {revokingId === invite.id ? "Revogando" : "Revogar"}
                    </button>
                  </div>
                </li>
              );
            })}
          </ul>
        </section>
      )}

      {!loading && tab === "usuarios" && (
        <section className="mt-6">
          <ul className="space-y-3" aria-label="Jogadores">
            {users.length === 0 && <li className="card-wood p-4 text-sm text-felt-500">Nenhum usuário ainda.</li>}
            {users.map((user) => (
              <li key={user.id} className="card-wood flex items-center gap-3 p-4">
                <span
                  aria-hidden="true"
                  className="grid size-10 place-items-center rounded-full bg-felt-700 font-display font-bold text-ivory-50"
                >
                  {user.displayName.trim().charAt(0).toUpperCase()}
                </span>
                <div className="min-w-0 flex-1">
                  <p className="truncate text-sm font-bold text-felt-700">{user.displayName}</p>
                  <p className="text-xs text-felt-500">
                    {user.role === "ADMIN" ? "Anfitrião geral" : "Jogador"}
                    {" · criado em " + formatDate(user.createdAt)}
                  </p>
                </div>
                <span
                  className={
                    "rounded-full px-2 py-0.5 text-[11px] font-bold " +
                    (user.isActive ? "bg-felt-500 text-ivory-50" : "bg-brass-500/15 text-brass-500")
                  }
                >
                  {user.isActive ? "ativo" : "inativo"}
                </span>
              </li>
            ))}
          </ul>
        </section>
      )}
    </main>
  );
}