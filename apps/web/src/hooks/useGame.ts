// apps/web/src/hooks/useGame.ts
"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { C2S, S2C, type Ack } from "@jogos/shared";
import { getSocket } from "@/lib/socket";

export interface GameView {
  matchId: string;
  gameSlug: string;
  roundIndex: number;
  version: number;
  totals?: Record<string, number>;
  state: any;
}

export interface RoundResultView {
  roundIndex: number;
  results: { userId: string; points: number }[];
  totals: { userId: string; score: number }[];
  nextRound: { index: number; startsAt: number } | null;
}

export interface StandingsView {
  matchId: string;
  standings: { userId: string; score: number; placement: number; isWinner: boolean; name?: string }[];
  achievements: { userId?: string; slug: string }[];
  mvpUserId: string | null;
}

export function useGame() {
  const [game, setGame] = useState<GameView | null>(null);
  const [roundResult, setRoundResult] = useState<RoundResultView | null>(null);
  const [standings, setStandings] = useState<StandingsView | null>(null);
  const [connected, setConnected] = useState(false);
  const versionRef = useRef<{ matchId: string; version: number }>({ matchId: "", version: 0 });

  useEffect(() => {
    const socket = getSocket();
    setConnected(socket.connected);

    const onConnect = () => setConnected(true);
    const onDisconnect = () => setConnected(false);
    const onState = (payload: GameView) => {
      const current = versionRef.current;
      if (payload.matchId === current.matchId && payload.version <= current.version) return;
      versionRef.current = { matchId: payload.matchId, version: payload.version };
      setGame(payload);
      setStandings(null);
    };
    const onRound = (payload: RoundResultView) => setRoundResult(payload);
    const onMatch = (payload: StandingsView) => {
      setStandings(payload);
      setGame(null);
      setRoundResult(null);
      versionRef.current = { matchId: "", version: 0 };
    };

    socket.on("connect", onConnect);
    socket.on("disconnect", onDisconnect);
    socket.on(S2C.GAME_STARTED, onState);
    socket.on(S2C.GAME_STATE, onState);
    socket.on(S2C.ROUND_ENDED, onRound);
    socket.on(S2C.MATCH_ENDED, onMatch);

    return () => {
      socket.off("connect", onConnect);
      socket.off("disconnect", onDisconnect);
      socket.off(S2C.GAME_STARTED, onState);
      socket.off(S2C.GAME_STATE, onState);
      socket.off(S2C.ROUND_ENDED, onRound);
      socket.off(S2C.MATCH_ENDED, onMatch);
    };
  }, []);

  const send = useCallback((action: Record<string, unknown>): Promise<Ack<unknown>> => {
    const socket = getSocket();
    if (!socket.connected) {
      return Promise.resolve({ ok: false, error: { code: "OFFLINE", message: "Sem conexão." } });
    }
    return new Promise<Ack<unknown>>((resolve) => {
      socket.emit(C2S.GAME_ACTION, { action }, (ack: unknown) => {
        if (ack && typeof ack === "object" && "ok" in ack) resolve(ack as Ack<unknown>);
        else resolve({ ok: false, error: { code: "INVALID_ACK" } });
      });
    });
  }, []);

  const reset = useCallback(() => {
    setGame(null);
    setRoundResult(null);
    setStandings(null);
    versionRef.current = { matchId: "", version: 0 };
  }, []);

  return { game, roundResult, standings, connected, send, reset };
}

export default useGame;