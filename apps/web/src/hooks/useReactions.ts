// apps/web/src/hooks/useReactions.ts
"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { C2S, S2C, REACTION_IDS, type ReactionId } from "@jogos/shared";
import { getSocket } from "@/lib/socket";
import { REACTION_COOLDOWN_MS } from "@/components/lobby/ReactionBar";
import type { FloatingReaction } from "@/components/reactions/ReactionLayer";

const MAX_ITEMS = 30;
const TTL_MS = 2600;

interface ReactionEvent {
  id?: string;
  userId: string;
  displayName: string;
  reactionId: ReactionId;
  ts: number;
}

export function useReactions() {
  const [items, setItems] = useState<FloatingReaction[]>([]);
  const [cooldown, setCooldown] = useState(false);
  const seqRef = useRef(0);
  const seenRef = useRef<Set<string>>(new Set());
  const timersRef = useRef<number[]>([]);
  const lastSentRef = useRef(0);
  const cooldownTimerRef = useRef<number | null>(null);

  useEffect(() => {
    const socket = getSocket();

    const onReaction = (payload: ReactionEvent) => {
      if (!REACTION_IDS.includes(payload.reactionId)) return;
      const dedupeKey = payload.id ?? payload.userId + "-" + String(payload.ts);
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
      setItems((prev) => prev.slice(-(MAX_ITEMS - 1)).concat(item));

      const timer = window.setTimeout(() => {
        setItems((prev) => prev.filter((entry) => entry.key !== item.key));
      }, TTL_MS);
      timersRef.current.push(timer);
    };

    socket.on(S2C.REACTION_NEW, onReaction);
    return () => {
      socket.off(S2C.REACTION_NEW, onReaction);
      for (let i = 0; i < timersRef.current.length; i += 1) {
        window.clearTimeout(timersRef.current[i]);
      }
      timersRef.current = [];
      if (cooldownTimerRef.current !== null) window.clearTimeout(cooldownTimerRef.current);
    };
  }, []);

  const send = useCallback((reactionId: ReactionId) => {
    if (!REACTION_IDS.includes(reactionId)) return;
    const now = Date.now();
    if (now - lastSentRef.current < REACTION_COOLDOWN_MS) return;
    lastSentRef.current = now;

    setCooldown(true);
    if (cooldownTimerRef.current !== null) window.clearTimeout(cooldownTimerRef.current);
    cooldownTimerRef.current = window.setTimeout(() => {
      setCooldown(false);
      cooldownTimerRef.current = null;
    }, REACTION_COOLDOWN_MS);

    const socket = getSocket();
    if (!socket.connected) return;
    socket.emit(C2S.REACTION_SEND, { reactionId });
  }, []);

  return { items, send, cooldown };
}

export default useReactions;