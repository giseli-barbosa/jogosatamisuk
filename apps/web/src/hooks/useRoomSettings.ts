"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { C2S, normalizeSettings, type Ack, type RoomSettings, type RoomSnapshot } from "@jogos/shared";

type Changes = Record<string, unknown>;

/** Intervalo entre envios, para arrastar um controle não estourar o limite do servidor. */
const SEND_GAP_MS = 150;
const pause = () => new Promise((resolve) => window.setTimeout(resolve, SEND_GAP_MS));

/** Recusas que falam de uma regra só, e não do envio inteiro. */
const SEPARABLE = ["SEATS_BELOW_OCCUPIED", "HOST_WATCHING"];

export interface RoomSettingsControl {
  /** O que a tela mostra: a configuração da sala, mais o que ainda está a caminho do servidor. */
  settings: RoomSettings;
  saving: boolean;
  /** Manda as mudanças. Devolve `false` se alguma delas foi recusada. */
  change: (changes: Changes) => Promise<boolean>;
  /** Espera o que falta salvar. Devolve `false` se alguma mudança foi recusada. */
  flush: () => Promise<boolean>;
}

/**
 * A configuração é da sala, não do navegador: cada mudança do anfitrião vai na hora para o servidor,
 * que a devolve a todos. Se for recusada, a tela volta ao que vale na sala.
 */
export function useRoomSettings(
  room: RoomSnapshot | null,
  emit: (event: string, payload: unknown) => Promise<Ack<unknown>>,
  onRefused: (ack: Ack<unknown>) => void
): RoomSettingsControl {
  const [pending, setPending] = useState<Changes>({});
  const queue = useRef<Changes>({});
  const running = useRef<Promise<Set<string>> | null>(null);
  const refused = useRef(onRefused);
  refused.current = onRefused;

  // Mudanças que sobraram não podem ir parar na próxima sala da pessoa.
  useEffect(
    () => () => {
      queue.current = {};
    },
    []
  );

  /** Esvazia a fila e devolve as regras recusadas. */
  const drain = useCallback(async (): Promise<Set<string>> => {
    const denied = new Set<string>();
    while (Object.keys(queue.current).length > 0) {
      const batch = queue.current;
      queue.current = {};
      let ack = await emit(C2S.LOBBY_SETTINGS, { settings: batch });
      const keys = Object.keys(batch);
      if (ack.ok) keys.forEach((key) => denied.delete(key));
      else if (keys.length === 1 || !SEPARABLE.includes(ack.error.code)) keys.forEach((key) => denied.add(key));
      else {
        // Uma regra recusada não pode levar as outras junto: manda uma por uma.
        for (const key of keys) {
          await pause();
          const single = await emit(C2S.LOBBY_SETTINGS, { settings: { [key]: batch[key] } });
          if (single.ok) denied.delete(key);
          else {
            denied.add(key);
            ack = single;
          }
        }
      }
      setPending((prev) => {
        const next = { ...prev };
        for (const key of keys) if (!(key in queue.current)) delete next[key];
        return next;
      });
      if (!ack.ok) refused.current(ack);
      await pause();
    }
    return denied;
  }, [emit]);

  const send = useCallback((): Promise<Set<string>> => {
    running.current ??= drain().finally(() => {
      running.current = null;
    });
    return running.current;
  }, [drain]);

  const flush = useCallback(async () => (await send()).size === 0, [send]);

  const change = useCallback(
    async (changes: Changes) => {
      Object.assign(queue.current, changes);
      setPending((prev) => ({ ...prev, ...changes }));
      const denied = await send();
      return !Object.keys(changes).some((key) => denied.has(key));
    },
    [send]
  );

  const settings = useMemo(
    () => normalizeSettings(room?.gameSlug ?? "forca", { ...room?.settings, ...pending }),
    [room?.gameSlug, room?.settings, pending]
  );

  return { settings, saving: Object.keys(pending).length > 0, change, flush };
}
