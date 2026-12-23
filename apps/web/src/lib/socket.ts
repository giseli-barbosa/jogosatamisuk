// apps/web/src/lib/socket.ts
"use client";

import { io, type Socket } from "socket.io-client";

let socket: Socket | null = null;

function buildSocket(): Socket {
  const opts = {
    path: "/socket.io",
    transports: ["websocket", "polling"] as ("websocket" | "polling")[],
    withCredentials: true,
    reconnection: true,
    reconnectionAttempts: Infinity,
    reconnectionDelay: 800,
    reconnectionDelayMax: 5000,
    timeout: 10000,
    autoConnect: true,
  };
  const devUrl = process.env.NEXT_PUBLIC_SOCKET_URL;
  return devUrl ? io(devUrl, opts) : io(opts);
}

export function getSocket(): Socket {
  if (typeof window === "undefined") {
    throw new Error("getSocket() só pode ser usado no cliente");
  }
  if (!socket) {
    socket = buildSocket();
  }
  return socket;
}

export function socketConnected(): boolean {
  return socket !== null && socket.connected;
}

export function closeSocket(): void {
  if (socket) {
    socket.removeAllListeners();
    socket.disconnect();
    socket = null;
  }
}

export type { Socket };