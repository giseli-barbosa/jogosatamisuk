// Acesso ao Socket.IO fora dos handlers (rotas HTTP), sem import circular.
import type { Server } from "socket.io";

let current: Server | null = null;

export function setIo(io: Server | null): void {
  current = io;
}

export function getIo(): Server | null {
  return current;
}

export const userChannel = (userId: string): string => "user:" + userId;
export const sessionChannel = (sessionId: string): string => "session:" + sessionId;

export function disconnectUser(userId: string): void {
  current?.in(userChannel(userId)).disconnectSockets(true);
}

export function disconnectSessions(sessionIds: string[]): void {
  if (sessionIds.length === 0) return;
  current?.in(sessionIds.map(sessionChannel)).disconnectSockets(true);
}
