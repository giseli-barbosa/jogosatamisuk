// apps/web/src/hooks/useRoom.ts
"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { getSocket } from "@/lib/socket";
import { syncClock } from "@/lib/clock";
import {
  C2S,
  S2C,
  type Ack,
  type LobbyUpdatedPayload,
  type PresenceUpdatedPayload,
  type ReactionId,
  type ReactionNewPayload,
  type RoomClosedPayload,
  type RoomRole,
  type RoomSnapshot,
  type RoomThemeId,
  type ThemeChangedPayload,
} from "@jogos/shared";
import { REACTION_COOLDOWN_MS } from "@/components/lobby/ReactionBar";
import type { FloatingReaction } from "@/components/reactions/ReactionLayer";

const MAX_REACTIONS = 30;
const REACTION_TTL_MS = 2600;
const ACK_TIMEOUT_MS = 8000;

function failAck(code: string, message = ""): Ack<unknown> {
  return { ok: false, error: { code, message } };
}

export interface RoomActions {
  ready: (ready: boolean) => Promise<Ack<unknown>>;
  settings: (settings: Record<string, unknown>) => Promise<Ack<unknown>>;
  theme: (themeId: RoomThemeId) => Promise<Ack<unknown>>;
  kick: (userId: string) => Promise<Ack<unknown>>;
  promote: (userId: string) => Promise<Ack<unknown>>;
  watch: () => Promise<Ack<unknown>>;
  sit: () => Promise<Ack<unknown>>;
  leave: () => Promise<Ack<unknown>>;
  start: () => Promise<Ack<unknown>>;
  restart: () => Promise<Ack<unknown>>;
}

export interface UseRoomResult {
  room: RoomSnapshot | null;
  role: RoomRole | null;
  canStart: boolean;
  connected: boolean;
  loading: boolean;
  error: string | null;
  closed: string | null;
  reactions: FloatingReaction[];
  sendReaction: (reactionId: ReactionId) => void;
  emit: (event: string, payload: unknown) => Promise<Ack<unknown>>;
  actions: RoomActions;
}

export function useRoom(code: string, asSpectator = false): UseRoomResult {
  const [room, setRoom] = useState<RoomSnapshot | null>(null);
  const [role, setRole] = useState<RoomRole | null>(null);
  const [canStart, setCanStart] = useState(false);
  const [connected, setConnected] = useState(false);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [closed, setClosed] = useState<string | null>(null);
  const [reactions, setReactions] = useState<FloatingReaction[]>([]);

  const seqRef = useRef(0);
  const seenRef = useRef<Set<string>>(new Set());
  const timersRef = useRef<number[]>([]);
  const lastSentRef = useRef(0);
  const joinedRef = useRef(false);
  const closedRef = useRef(false);

  const emit = useCallback((event: string, payload: unknown): Promise<Ack<unknown>> => {
    const socket = getSocket();
    if (!socket.connected) {
      return Promise.resolve(failAck("OFFLINE", "Sem conexão com a sala."));
    }
    return new Promise<Ack<unknown>>((resolve) => {
      const settle = (ack: Ack<unknown>) => {
        window.clearTimeout(timer);
        socket.off("disconnect", dropped);
        resolve(ack);
      };
      // A resposta a um pedido não chega depois de uma queda: não adianta esperar por ela.
      const dropped = () => settle(failAck("OFFLINE", "A conexão caiu. Tente de novo."));
      const timer = window.setTimeout(
        () => settle(failAck("TIMEOUT", "O servidor não respondeu a tempo.")),
        ACK_TIMEOUT_MS
      );
      socket.once("disconnect", dropped);
      socket.emit(event, payload, (ack: unknown) => {
        const valid = ack && typeof ack === "object" && "ok" in ack;
        settle(valid ? (ack as Ack<unknown>) : failAck("INVALID_ACK", "Resposta inválida do servidor."));
      });
    });
  }, []);

  const join = useCallback(() => {
    if (closedRef.current) return;
    void emit(C2S.ROOM_JOIN, { roomCode: code, asSpectator }).then((ack) => {
      if (ack.ok) {
        const data = ack.data as { room: RoomSnapshot; role?: RoomRole };
        joinedRef.current = true;
        setRoom(data.room);
        setRole(data.role ?? null);
        setError(null);
        setLoading(false);
      } else if (ack.error.code === "ROOM_NOT_FOUND" && joinedRef.current) {
        // Voltou de uma queda e a sala em que estava sumiu. Não há como saber o motivo.
        joinedRef.current = false;
        closedRef.current = true;
        setClosed("ROOM_GONE");
      } else if (ack.error.code !== "OFFLINE") {
        // Se a conexão caiu, o onConnect entra de novo: a mesa continua na tela.
        setError(ack.error.code);
        setLoading(false);
      }
    });
  }, [code, asSpectator, emit]);

  useEffect(() => {
    const socket = getSocket();
    closedRef.current = false;
    joinedRef.current = false;
    seenRef.current = new Set();
    setLoading(true);
    setClosed(null);
    setConnected(socket.connected);

    const onConnect = () => {
      setConnected(true);
      void syncClock(socket);
      join();
    };
    const onDisconnect = (reason: string) => {
      setConnected(false);
      // O servidor só derruba o socket quando a sessão acaba (saída, conta desativada, senha trocada).
      if (reason === "io server disconnect") onClosed({ reason: "SESSION_ENDED" });
    };
    // Recusado por falta de sessão, o socket não tenta de novo: sem isto, a tela ficaria em "reconectando".
    const onRefused = (refusal: Error) => {
      if (refusal.message === "UNAUTHORIZED") onClosed({ reason: "SESSION_ENDED" });
    };
    const onLobby = (payload: LobbyUpdatedPayload) => {
      setCanStart(payload.canStart);
      setRoom((prev) => {
        if (!prev) return prev;
        return Object.assign({}, prev, {
          code: payload.code,
          gameSlug: payload.gameSlug,
          phase: payload.phase,
          hostId: payload.hostId,
          maxPlayers: payload.maxPlayers,
          themeId: payload.themeId,
          settings: payload.settings,
          players: payload.players,
          spectators: payload.spectators,
        });
      });
    };
    const onPresence = (payload: PresenceUpdatedPayload) => {
      setRoom((prev) => {
        if (!prev) return prev;
        let players = prev.players;
        let spectators = prev.spectators;
        if (payload.removed) {
          players = prev.players.filter((seat) => seat.userId !== payload.userId);
          spectators = prev.spectators.filter((entry) => entry.userId !== payload.userId);
        } else if (payload.role === "spectator") {
          players = prev.players.filter((seat) => seat.userId !== payload.userId);
        } else if (payload.role === "player") {
          spectators = prev.spectators.filter((entry) => entry.userId !== payload.userId);
          players = prev.players.map((seat) =>
            seat.userId === payload.userId ? Object.assign({}, seat, { connected: payload.connected }) : seat
          );
        } else {
          players = prev.players.map((seat) =>
            seat.userId === payload.userId ? Object.assign({}, seat, { connected: payload.connected }) : seat
          );
        }
        return Object.assign({}, prev, { players, spectators });
      });
    };
    const onTheme = (payload: ThemeChangedPayload) => {
      setRoom((prev) => (prev ? Object.assign({}, prev, { themeId: payload.themeId }) : prev));
    };
    const onSnapshot = (payload: RoomSnapshot) => {
      setRoom(payload);
      setLoading(false);
    };
    const onClosed = (payload: RoomClosedPayload) => {
      closedRef.current = true;
      joinedRef.current = false;
      setClosed(payload.reason);
    };
    const onGameStarted = () => {
      setRoom((prev) => (prev ? Object.assign({}, prev, { phase: "PLAYING" }) : prev));
    };
    const onMatchEnded = () => {
      setRoom((prev) => (prev ? Object.assign({}, prev, { phase: "ENDED" }) : prev));
    };
    const onError = (payload: { code: string }) => {
      setError(payload.code);
    };
    const onReaction = (payload: ReactionNewPayload) => {
      const dedupeKey = payload.id || payload.userId + "-" + String(payload.ts);
      if (seenRef.current.has(dedupeKey)) return;
      seenRef.current.add(dedupeKey);
      if (seenRef.current.size > 400) seenRef.current.clear();
      seqRef.current += 1;
      const item: FloatingReaction = {
        key: seqRef.current,
        reactionId: payload.reactionId,
        displayName: payload.displayName,
        x: 8 + Math.random() * 80,
      };
      setReactions((prev) => prev.slice(-(MAX_REACTIONS - 1)).concat(item));
      const timer = window.setTimeout(() => {
        setReactions((prev) => prev.filter((entry) => entry.key !== item.key));
      }, REACTION_TTL_MS);
      timersRef.current.push(timer);
    };

    socket.on("connect", onConnect);
    socket.on("disconnect", onDisconnect);
    socket.on("connect_error", onRefused);
    socket.on(S2C.LOBBY_UPDATED, onLobby);
    socket.on(S2C.PRESENCE_UPDATED, onPresence);
    socket.on(S2C.THEME_CHANGED, onTheme);
    socket.on(S2C.ROOM_SNAPSHOT, onSnapshot);
    socket.on(S2C.ROOM_CLOSED, onClosed);
    socket.on(S2C.GAME_STARTED, onGameStarted);
    socket.on(S2C.MATCH_ENDED, onMatchEnded);
    socket.on(S2C.ERROR, onError);
    socket.on(S2C.REACTION_NEW, onReaction);

    // Sem conexão ainda, quem entra na sala é o onConnect.
    if (socket.connected) {
      void syncClock(socket);
      join();
    }

    return () => {
      socket.off("connect", onConnect);
      socket.off("disconnect", onDisconnect);
      socket.off("connect_error", onRefused);
      socket.off(S2C.LOBBY_UPDATED, onLobby);
      socket.off(S2C.PRESENCE_UPDATED, onPresence);
      socket.off(S2C.THEME_CHANGED, onTheme);
      socket.off(S2C.ROOM_SNAPSHOT, onSnapshot);
      socket.off(S2C.ROOM_CLOSED, onClosed);
      socket.off(S2C.GAME_STARTED, onGameStarted);
      socket.off(S2C.MATCH_ENDED, onMatchEnded);
      socket.off(S2C.ERROR, onError);
      socket.off(S2C.REACTION_NEW, onReaction);
      for (let i = 0; i < timersRef.current.length; i += 1) {
        window.clearTimeout(timersRef.current[i]);
      }
      timersRef.current = [];
      if (joinedRef.current && !closedRef.current) {
        void emit(C2S.ROOM_LEAVE, {});
      }
      joinedRef.current = false;
    };
  }, [code, emit, join]);

  const sendReaction = useCallback(
    (reactionId: ReactionId) => {
      const now = Date.now();
      if (now - lastSentRef.current < REACTION_COOLDOWN_MS) return;
      lastSentRef.current = now;
      void emit(C2S.REACTION_SEND, { reactionId });
    },
    [emit]
  );

  const actions = useMemo<RoomActions>(
    () => ({
      ready: (ready: boolean) => emit(C2S.LOBBY_READY, { ready }),
      settings: (settings: Record<string, unknown>) => emit(C2S.LOBBY_SETTINGS, { settings }),
      theme: (themeId: RoomThemeId) => emit(C2S.LOBBY_THEME, { themeId }),
      kick: (userId: string) => emit(C2S.LOBBY_KICK, { userId }),
      promote: (userId: string) => emit(C2S.LOBBY_PROMOTE, { userId }),
      watch: () => emit(C2S.ROOM_WATCH, {}),
      sit: () => emit(C2S.ROOM_SIT, {}),
      leave: () => emit(C2S.ROOM_LEAVE, {}),
      start: () => emit(C2S.GAME_START, {}),
      restart: () => emit(C2S.MATCH_RESTART, {}),
    }),
    [emit]
  );

  return {
    room,
    role,
    canStart,
    connected,
    loading,
    error,
    closed,
    reactions,
    sendReaction,
    emit,
    actions,
  };
}

export default useRoom;