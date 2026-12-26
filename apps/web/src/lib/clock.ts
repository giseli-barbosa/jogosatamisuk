// Relógio do servidor. Os prazos vêm dele, e o relógio do aparelho pode estar adiantado ou atrasado.
import { C2S } from "@jogos/shared";
import type { Socket } from "socket.io-client";

let offset = 0;

export function serverNow(): number {
  return Date.now() + offset;
}

/** Três medidas; vale a de resposta mais rápida, que é a mais exata. */
export async function syncClock(socket: Socket): Promise<void> {
  let best = Infinity;
  for (let i = 0; i < 3; i += 1) {
    try {
      const sent = Date.now();
      const ack = await socket.timeout(4000).emitWithAck(C2S.TIME_SYNC, {});
      const delay = Date.now() - sent;
      const now = Number(ack?.data?.serverNow);
      if (!Number.isFinite(now) || delay >= best) continue;
      best = delay;
      offset = now + delay / 2 - Date.now();
    } catch {
      return;
    }
  }
}
