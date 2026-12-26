"use client";

import { useCallback, useEffect, useState, type FormEvent } from "react";
import { createInvite, listInvites, revokeInvite, setInviteOnly, signupOpen, type Invite } from "@/lib/api";
import { copyText } from "@/lib/clipboard";
import { errorText } from "@/lib/messages";
import ConfirmButton from "@/components/ui/ConfirmButton";

const HOUR_OPTIONS = [24, 48, 72, 168, 720];

function formatDate(value: string | null): string {
  if (!value) return "sem expiração";
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return "sem expiração";
  return date.toLocaleDateString("pt-BR") + " " + date.toLocaleTimeString("pt-BR", { hour: "2-digit", minute: "2-digit" });
}

export default function InvitesTab() {
  const [invites, setInvites] = useState<Invite[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [creating, setCreating] = useState(false);
  const [label, setLabel] = useState("");
  const [maxUses, setMaxUses] = useState(1);
  const [hours, setHours] = useState(72);
  const [lastUrl, setLastUrl] = useState("");
  const [revokingId, setRevokingId] = useState<string | null>(null);
  const [copiedId, setCopiedId] = useState<string | null>(null);
  /** null: ainda não se sabe, então a chave não aparece. */
  const [open, setOpen] = useState<boolean | null>(null);
  const [switching, setSwitching] = useState(false);

  const load = useCallback(async () => {
    setLoading(true);
    setError("");
    const [list, isOpen] = await Promise.allSettled([listInvites(), signupOpen()]);
    if (list.status === "fulfilled") setInvites(list.value);
    setOpen(isOpen.status === "fulfilled" ? isOpen.value : null);
    const failed = [list, isOpen].find((result) => result.status === "rejected");
    if (failed) setError(errorText(failed.reason));
    setLoading(false);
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
      setError(errorText(err));
    } finally {
      setCreating(false);
    }
  }

  async function handleSwitch() {
    if (open === null) return;
    setSwitching(true);
    setError("");
    try {
      await setInviteOnly(open);
      setOpen(!open);
    } catch (err) {
      setError(errorText(err));
    } finally {
      setSwitching(false);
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
      setError(errorText(err));
    } finally {
      setRevokingId(null);
    }
  }

  function inviteUrl(invite: Invite): string {
    if (typeof window === "undefined") return "/convite/" + invite.token;
    return window.location.origin + "/convite/" + invite.token;
  }

  async function handleCopy(invite: Invite) {
    if (await copyText(inviteUrl(invite))) {
      setCopiedId(invite.id);
      window.setTimeout(() => setCopiedId(null), 1600);
    }
  }

  return (
    <div>
      {error.length > 0 && (
        <p role="alert" className="mt-4 rounded-lg bg-brass-500/10 px-3 py-2 text-sm text-brass-300">
          {error}
        </p>
      )}

      {loading && <p className="mt-6 text-sm text-ivory-100/70">Carregando dados.</p>}

      {!loading && (
        <section className="mt-6 space-y-5">
          {open !== null && (
            <div className="card-wood flex flex-wrap items-center gap-x-4 gap-y-3 p-5">
              <div className="min-w-0 flex-1 basis-56">
                <h2 className="font-display text-base font-bold text-felt-700">
                  Cadastro só com convite: {open ? "desligado" : "ligado"}
                </h2>
                <p className="mt-1 text-xs text-felt-500">
                  {open
                    ? "Qualquer pessoa que achar o site pode criar conta."
                    : "Só cria conta quem tem um convite daqui ou o link de uma sala aberta."}
                </p>
              </div>
              <ConfirmButton
                label={open ? "Ligar" : "Desligar"}
                confirmLabel={open ? "Fechar o cadastro?" : "Abrir para todos?"}
                disabled={switching}
                onConfirm={handleSwitch}
              />
            </div>
          )}

          <form onSubmit={handleCreate} className="card-wood p-5" aria-label="Criar convite">
            <h2 className="font-display text-base font-bold text-felt-700">Novo convite</h2>
            <p className="mt-1 text-xs text-felt-500">
              A pessoa cria a conta com e-mail e senha e confirma o e-mail para entrar. Para chamar para uma mesa, use o link da própria sala.
            </p>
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
                  void copyText(lastUrl);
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
    </div>
  );
}
