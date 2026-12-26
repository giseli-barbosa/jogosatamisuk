"use client";

import { useCallback, useMemo, useRef, useState } from "react";
import { C2S, normalizeSettings, type Ack, type RoomSettings, type RoomSnapshot } from "@jogos/shared";

type Changes = Record<string, unknown>;

/** Intervalo entre envios, para arrastar um controle não estourar o limite do servidor. */
const SEND_GAP_MS = 150;

export interface RoomSettingsControl {
  /** O que a tela mostra: a configuração da sala, mais o que ainda está a caminho do servidor. */
  settings: RoomSettings;
  saving: boolean;
  change: (changes: Changes) => void;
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
  const running = useRef<Promise<boolean> | null>(null);
  const refused = useRef(onRefused);
  refused.current = onRefused;

  const drain = useCallback(async (): Promise<boolean> => {
    let accepted = true;
    while (Object.keys(queue.current).length > 0) {
      const batch = queue.current;
      queue.current = {};
      const ack = await emit(C2S.LOBBY_SETTINGS, { settings: batch });
      setPending((prev) => {
        const next = { ...prev };
        for (const key of Object.keys(batch)) if (!(key in queue.current)) delete next[key];
        return next;
      });
      if (!ack.ok) {
        accepted = false;
        refused.current(ack);
      }
      await new Promise((resolve) => window.setTimeout(resolve, SEND_GAP_MS));
    }
    return accepted;
  }, [emit]);

  const flush = useCallback((): Promise<boolean> => {
    running.current ??= drain().finally(() => {
      running.current = null;
    });
    return running.current;
  }, [drain]);

  const change = useCallback(
    (changes: Changes) => {
      Object.assign(queue.current, changes);
      setPending((prev) => ({ ...prev, ...changes }));
      void flush();
    },
    [flush]
  );

  const settings = useMemo(
    () => normalizeSettings(room?.gameSlug ?? "forca", { ...room?.settings, ...pending }),
    [room?.gameSlug, room?.settings, pending]
  );

  return { settings, saving: Object.keys(pending).length > 0, change, flush };
}
