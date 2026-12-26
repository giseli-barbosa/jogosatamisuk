// apps/server/src/realtime/io.ts
import { Server } from "socket.io";
import type { Server as HttpServer } from "node:http";
import { C2S, S2C, timeSyncSchema, type PublicUser } from "@jogos/shared";
import { sessionByToken } from "../services/auth.service";
import { config } from "../config";
import { sessionChannel, setIo, userChannel } from "./hub";
import { rooms } from "./rooms/RoomManager";
import { registerRoomHandlers } from "./handlers/room.handlers";
import { registerLobbyHandlers } from "./handlers/lobby.handlers";
import { registerReactionHandlers } from "./handlers/reaction.handlers";
import { registerGameHandlers } from "./handlers/game.handlers";
import { dropSocket, startRateLimitSweep } from "./rateLimit";

function tokenFromCookie(header: string | undefined): string | undefined {
  if (!header) return undefined;
  const match = header.match(/(?:^|;\s*)jogos_session=([^;]+)/);
  return match ? decodeURIComponent(match[1]) : undefined;
}

/** O que a aba antiga ainda pode pedir: entrar, sair, criar sala e acertar o relógio. */
const OLD_TAB_EVENTS: string[] = [C2S.ROOM_JOIN, C2S.ROOM_LEAVE, C2S.ROOM_CREATE, C2S.TIME_SYNC];

function originAllowed(origin: string | undefined): boolean {
  if (!origin) return true;
  return origin === config.PUBLIC_ORIGIN;
}

export function attachRealtime(httpServer: HttpServer): Server {
  const io = new Server(httpServer, {
    path: "/socket.io",
    pingInterval: 25000,
    pingTimeout: 20000,
    maxHttpBufferSize: 16384,
    cors: { origin: config.PUBLIC_ORIGIN, credentials: true },
    allowRequest: (req, callback) => {
      callback(null, originAllowed(req.headers.origin));
    },
  });

  io.use(async (socket, next) => {
    if (!originAllowed(socket.handshake.headers.origin)) {
      next(new Error("BAD_ORIGIN"));
      return;
    }
    const authToken =
      typeof socket.handshake.auth?.token === "string" ? socket.handshake.auth.token : undefined;
    const token = authToken ?? tokenFromCookie(socket.handshake.headers.cookie);
    const session = await sessionByToken(token);
    if (!session) {
      next(new Error("UNAUTHORIZED"));
      return;
    }
    const user: PublicUser = {
      id: session.user.id,
      displayName: session.user.displayName,
      avatarId: session.user.avatarId,
      role: session.user.role === "ADMIN" ? "ADMIN" : "PLAYER",
    };
    socket.data.user = user;
    socket.data.sessionId = session.id;
    next();
  });

  io.on("connection", (socket) => {
    void socket.join([userChannel(socket.data.user.id), sessionChannel(socket.data.sessionId)]);
    // Só o dado e a função de resposta seguem adiante: outro argumento no lugar dela derrubaria o servidor.
    socket.use((packet, next) => {
      const ack = typeof packet[2] === "function" ? packet[2] : undefined;
      packet.splice(1, packet.length, packet[1], ack);
      if (!socket.data.otherTab || OLD_TAB_EVENTS.includes(packet[0])) return next();
      ack?.({ ok: false, error: { code: "OTHER_TAB", message: "" } });
    });
    registerRoomHandlers(io, socket);
    registerLobbyHandlers(io, socket);
    registerReactionHandlers(io, socket);
    registerGameHandlers(io, socket);

    socket.on(C2S.TIME_SYNC, (payload: unknown, ack?: (response: unknown) => void) => {
      const parsed = timeSyncSchema.safeParse(payload ?? {});
      const t0 = parsed.success ? parsed.data.t0 ?? 0 : 0;
      ack?.({ ok: true, data: { t0, serverNow: Date.now() } });
    });

    socket.on("disconnect", () => {
      rooms.handleDisconnect(io, socket);
      dropSocket(socket.id);
    });

    socket.on("error", (error) => {
      socket.emit(S2C.ERROR, { code: "SOCKET_ERROR", message: String(error) });
    });
  });

  setIo(io);
  rooms.startGc(io);
  startRateLimitSweep(() => Array.from(io.sockets.sockets.keys()));

  return io;
}

export default attachRealtime;