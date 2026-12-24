"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { errorText } from "@/lib/messages";

/** Carrega dados ao abrir e quando `load` muda; respostas antigas são descartadas. */
export function useLoad<T>(load: () => Promise<T>) {
  const [data, setData] = useState<T | null>(null);
  const [error, setError] = useState("");
  const latest = useRef(0);

  const reload = useCallback(async () => {
    const request = ++latest.current;
    try {
      const result = await load();
      if (request !== latest.current) return;
      setData(result);
      setError("");
    } catch (err) {
      if (request === latest.current) setError(errorText(err));
    }
  }, [load]);

  useEffect(() => {
    void reload();
  }, [reload]);

  return { data, error, setError, reload };
}

export function formatDateTime(value: string | null): string {
  if (!value) return "—";
  return new Date(value).toLocaleString("pt-BR", { dateStyle: "short", timeStyle: "short" });
}

export const tagClass = "rounded-full bg-ivory-100 px-2 py-0.5 text-[11px] font-semibold text-felt-500";
export const errorClass = "mt-4 rounded-lg bg-brass-500/10 px-3 py-2 text-sm text-brass-300";
export const mutedClass = "mt-4 text-sm text-ivory-100/70";
