// apps/server/src/engine/GameContext.ts
import { randomInt } from "node:crypto";
import type { GameContext } from "./GamePlugin";
import type { Room } from "../realtime/rooms/Room";

export function makeContext(room: Room, onFire: (timerId: string) => void): GameContext {
  const context: GameContext = {
    used: room.used,
    rng: {
      int(maxExclusive: number): number {
        if (!Number.isFinite(maxExclusive) || maxExclusive <= 0) return 0;
        return randomInt(Math.floor(maxExclusive));
      },
    },
    setTimer(ms: number, id: string): void {
      context.clearTimer(id);
      const delay = Math.max(0, Math.floor(ms));
      const timer = setTimeout(() => {
        room.timers.delete(id);
        onFire(id);
      }, delay);
      room.timers.set(id, timer);
    },
    clearTimer(id: string): void {
      const existing = room.timers.get(id);
      if (existing) {
        clearTimeout(existing);
        room.timers.delete(id);
      }
    },
    log(message: string): void {
      console.log("[jogos][" + room.code + "] " + message);
    },
  };
  return context;
}

export default makeContext;