// apps/web/src/components/lobby/LobbySettings.tsx
"use client";

import { useEffect, useState } from "react";
import {
  DIFFICULTIES,
  DIFFICULTY_LABELS,
  GAME_META,
  normalizeDifficulty,
  STOP_IDLE_SECONDS,
  type Ack,
  type Difficulty,
  type RoomSettings,
  type RoomSnapshot,
  type RoomThemeId,
  type Spectator,
} from "@jogos/shared";

export type { RoomThemeId } from "@jogos/shared";
export type LobbySpectator = Spectator;
export type LobbyRoom = RoomSnapshot;

export interface RoomTheme {
  id: RoomThemeId;
  name: string;
  dots: [string, string, string];
  vars: Record<string, string>;
}

export const ROOM_THEMES: RoomTheme[] = [
  {
    id: "feltro",
    name: "Feltro",
    dots: ["#1b3a2f", "#d99a3a", "#faf7ef"],
    vars: {
      "--color-felt-900": "#0f241b",
      "--color-felt-700": "#1b3a2f",
      "--color-felt-500": "#2e5c46",
      "--color-wood-700": "#5b3a21",
      "--color-brass-500": "#d99a3a",
      "--color-brass-300": "#e0b25a",
      "--color-ivory-50": "#faf7ef",
      "--color-ivory-100": "#f3eddd",
      "--color-ink": "#20302a",
      "--color-paper": "#f3eddd",
      "--color-muted": "#9db4a6",
      "--color-glow": "#e0b25a",
      "--color-accent": "#e0b25a",
      "--color-card-a": "#24503c",
      "--color-card-b": "#173a2b",
    },
  },
  {
    id: "carvalho",
    name: "Carvalho",
    dots: ["#3a2412", "#e0a53a", "#fdf6e8"],
    vars: {
      "--color-felt-900": "#241609",
      "--color-felt-700": "#3a2412",
      "--color-felt-500": "#5c3a1c",
      "--color-wood-700": "#7a4a22",
      "--color-brass-500": "#e0a53a",
      "--color-brass-300": "#f0c46a",
      "--color-ivory-50": "#fdf6e8",
      "--color-ivory-100": "#f6e8cf",
      "--color-ink": "#33220f",
      "--color-paper": "#f6e8cf",
      "--color-muted": "#c0a37e",
      "--color-glow": "#f0c46a",
      "--color-accent": "#f0c46a",
      "--color-card-a": "#6b4220",
      "--color-card-b": "#4a2c12",
    },
  },
  {
    id: "neon",
    name: "Neon",
    dots: ["#160f26", "#ff3d8e", "#22d3ee"],
    vars: {
      "--color-felt-900": "#0b0714",
      "--color-felt-700": "#160f26",
      "--color-felt-500": "#241640",
      "--color-wood-700": "#3a2a5c",
      "--color-brass-500": "#ff3d8e",
      "--color-brass-300": "#22d3ee",
      "--color-ivory-50": "#f2ecff",
      "--color-ivory-100": "#e4dafc",
      "--color-ink": "#241640",
      "--color-paper": "#ece4ff",
      "--color-muted": "#9a8cc0",
      "--color-glow": "#ff3d8e",
      "--color-accent": "#22d3ee",
      "--color-card-a": "#2c1b4e",
      "--color-card-b": "#1a1033",
    },
  },
  {
    id: "oceano",
    name: "Oceano",
    dots: ["#0a2233", "#ff7a59", "#37c8e8"],
    vars: {
      "--color-felt-900": "#04121e",
      "--color-felt-700": "#0a2233",
      "--color-felt-500": "#12405a",
      "--color-wood-700": "#1d5a74",
      "--color-brass-500": "#ff7a59",
      "--color-brass-300": "#37c8e8",
      "--color-ivory-50": "#f2fbff",
      "--color-ivory-100": "#e6f6fd",
      "--color-ink": "#0c2a3a",
      "--color-paper": "#e6f6fd",
      "--color-muted": "#8fb6c6",
      "--color-glow": "#37c8e8",
      "--color-accent": "#37c8e8",
      "--color-card-a": "#15506c",
      "--color-card-b": "#0c3348",
    },
  },
  {
    id: "vinho",
    name: "Vinho",
    dots: ["#33121c", "#e8c15a", "#fdf4ec"],
    vars: {
      "--color-felt-900": "#1c0a10",
      "--color-felt-700": "#33121c",
      "--color-felt-500": "#571e2e",
      "--color-wood-700": "#6e2a38",
      "--color-brass-500": "#e8c15a",
      "--color-brass-300": "#f0d48a",
      "--color-ivory-50": "#fdf4ec",
      "--color-ivory-100": "#f8ead9",
      "--color-ink": "#3a1620",
      "--color-paper": "#f8ead9",
      "--color-muted": "#c79a9a",
      "--color-glow": "#e8c15a",
      "--color-accent": "#f0d48a",
      "--color-card-a": "#5e2233",
      "--color-card-b": "#401523",
    },
  },
  {
    id: "pergaminho",
    name: "Pergaminho",
    dots: ["#f3ead6", "#9a5b23", "#fffdf6"],
    vars: {
      "--color-felt-900": "#e8dcc2",
      "--color-felt-700": "#f3ead6",
      "--color-felt-500": "#fbf5e6",
      "--color-wood-700": "#a9825a",
      "--color-brass-500": "#9a5b23",
      "--color-brass-300": "#b4762e",
      "--color-ivory-50": "#fffdf6",
      "--color-ivory-100": "#f3ead6",
      "--color-ink": "#3c2c18",
      "--color-paper": "#4a3820",
      "--color-muted": "#8a7355",
      "--color-glow": "#b4762e",
      "--color-accent": "#b4762e",
      "--color-card-a": "#e5d3ae",
      "--color-card-b": "#d8c193",
    },
  },
  {
    id: "meia-noite",
    name: "Meia-noite",
    dots: ["#0d1626", "#7cc4ff", "#eef6ff"],
    vars: {
      "--color-felt-900": "#060b16",
      "--color-felt-700": "#0d1626",
      "--color-felt-500": "#17263f",
      "--color-wood-700": "#263a56",
      "--color-brass-500": "#7cc4ff",
      "--color-brass-300": "#a8dcff",
      "--color-ivory-50": "#eef6ff",
      "--color-ivory-100": "#e2eefb",
      "--color-ink": "#12233a",
      "--color-paper": "#e2eefb",
      "--color-muted": "#8aa2bd",
      "--color-glow": "#7cc4ff",
      "--color-accent": "#a8dcff",
      "--color-card-a": "#1e3350",
      "--color-card-b": "#12233c",
    },
  },
  {
    id: "floresta",
    name: "Floresta",
    dots: ["#14301c", "#a3e635", "#f4fbe9"],
    vars: {
      "--color-felt-900": "#0a1c10",
      "--color-felt-700": "#14301c",
      "--color-felt-500": "#1f4a2b",
      "--color-wood-700": "#3c5a2e",
      "--color-brass-500": "#a3e635",
      "--color-brass-300": "#d4f77a",
      "--color-ivory-50": "#f4fbe9",
      "--color-ivory-100": "#eaf6d8",
      "--color-ink": "#1c3312",
      "--color-paper": "#eaf6d8",
      "--color-muted": "#9cb88a",
      "--color-glow": "#a3e635",
      "--color-accent": "#d4f77a",
      "--color-card-a": "#2a5232",
      "--color-card-b": "#1a3a22",
    },
  },
];

export function getRoomTheme(id: string | null | undefined): RoomTheme {
  const found = ROOM_THEMES.find((theme) => theme.id === id);
  return found ?? ROOM_THEMES[0];
}

export function applyRoomTheme(id: string | null | undefined, target?: HTMLElement | null): void {
  if (typeof document === "undefined") return;
  const element = target ?? document.documentElement;
  const theme = getRoomTheme(id);
  element.dataset.theme = theme.id;
  const keys = Object.keys(theme.vars);
  for (let i = 0; i < keys.length; i += 1) {
    element.style.setProperty(keys[i], theme.vars[keys[i]]);
  }
}

export function clearRoomTheme(target?: HTMLElement | null): void {
  if (typeof document === "undefined") return;
  const element = target ?? document.documentElement;
  const keys = Object.keys(ROOM_THEMES[0].vars);
  for (let i = 0; i < keys.length; i += 1) {
    element.style.removeProperty(keys[i]);
  }
  delete element.dataset.theme;
}

export interface LobbySettingsProps {
  room: RoomSnapshot;
  me: string | null;
  canStart: boolean;
  onEmit: (event: string, payload: unknown) => Promise<Ack<unknown> | null | undefined>;
  onToast?: (message: string, isError: boolean) => void;
}

const FORCA_LEVELS: Record<Difficulty, string> = {
  MUITO_FACIL: "Palavras curtas do dia a dia.",
  FACIL: "Palavras comuns, um pouco maiores.",
  MEDIA: "Palavras conhecidas, com letras menos óbvias.",
  DIFICIL: "Palavras longas ou pouco usadas.",
  MUITO_DIFICIL: "Palavras raras e objetos pouco conhecidos.",
};

const MEMORIA_LEVELS: Record<Difficulty, string> = {
  MUITO_FACIL: "Objetos bem diferentes.",
  FACIL: "Só bichos.",
  MEDIA: "O mesmo desenho, com cores e detalhes diferentes.",
  DIFICIL: "O mesmo desenho e a mesma cor: mudam dois detalhes ou mais.",
  MUITO_DIFICIL: "Desenhos quase iguais: muda um detalhe só.",
};

interface Draft {
  rounds: number;
  maxErrors: number;
  difficulty: Difficulty;
  turnSeconds: number;
  roundSeconds: number;
  reviewSeconds: number;
  minAnswers: number;
  pairs: number;
  categories: string;
  seatsMax: number;
  allowSpectators: boolean;
}

const DEFAULT_CATEGORIES = ["Nome", "Cidade", "Animal", "Fruta", "Cor", "Objeto", "Profissão", "Comida"];

function clamp(value: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, value));
}

function readNumber(settings: Record<string, unknown>, key: string, fallback: number): number {
  const parsed = Number(settings[key]);
  return Number.isFinite(parsed) ? parsed : fallback;
}

function readBoolean(settings: Record<string, unknown>, key: string, fallback: boolean): boolean {
  const value = settings[key];
  return typeof value === "boolean" ? value : fallback;
}

function readCategories(settings: Record<string, unknown>): string[] {
  const value = settings.categories;
  if (Array.isArray(value)) {
    const list = value.filter((item): item is string => typeof item === "string" && item.trim().length > 0);
    if (list.length >= 2) return list;
  }
  return DEFAULT_CATEGORIES;
}

function readDraft(room: RoomSnapshot): Draft {
  const defaults = GAME_META[room.gameSlug].defaults;
  const settings = room.settings;
  return {
    rounds: clamp(readNumber(settings, "rounds", readNumber(defaults, "rounds", 3)), 1, 10),
    maxErrors: clamp(readNumber(settings, "maxErrors", readNumber(defaults, "maxErrors", 6)), 4, 10),
    difficulty: normalizeDifficulty(settings.difficulty, normalizeDifficulty(defaults.difficulty, "MEDIA")),
    turnSeconds: clamp(readNumber(settings, "turnSeconds", readNumber(defaults, "turnSeconds", 30)), 10, 60),
    roundSeconds: clamp(readNumber(settings, "roundSeconds", readNumber(defaults, "roundSeconds", 90)), 30, 180),
    reviewSeconds: clamp(readNumber(settings, "reviewSeconds", readNumber(defaults, "reviewSeconds", 30)), 10, 60),
    minAnswers: clamp(
      readNumber(settings, "minAnswers", readNumber(defaults, "minAnswers", 5)),
      0,
      readCategories(settings).length
    ),
    pairs: clamp(readNumber(settings, "pairs", readNumber(defaults, "pairs", 12)), 6, 24),
    categories: readCategories(settings).join(", "),
    seatsMax: clamp(readNumber(settings, "seatsMax", room.maxPlayers), 2, 8),
    allowSpectators: readBoolean(settings, "allowSpectators", true),
  };
}

function parseCategories(text: string): string[] | null {
  const parts = text.split(/[,;\n]/);
  const seen = new Set<string>();
  const out: string[] = [];
  for (let i = 0; i < parts.length; i += 1) {
    const value = parts[i].trim().slice(0, 24);
    if (value.length === 0) continue;
    const key = value.toLowerCase();
    if (seen.has(key)) continue;
    seen.add(key);
    out.push(value);
  }
  if (out.length < 2 || out.length > 12) return null;
  return out;
}

const headingCls =
  "font-display text-sm font-bold uppercase tracking-[0.18em] text-[color:var(--color-brass-500)]";
const labelCls = "text-xs font-semibold";
const mutedCls = "text-xs opacity-70";
const btnPrimary =
  "rounded-xl bg-[color:var(--color-felt-700)] px-4 py-2.5 text-sm font-semibold text-[color:var(--color-paper)] transition hover:brightness-110 active:scale-[0.98] disabled:cursor-not-allowed disabled:opacity-50 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[color:var(--color-brass-500)]";
const btnGhost =
  "rounded-xl border border-[color:var(--color-wood-700)]/40 px-4 py-2.5 text-sm font-semibold transition hover:bg-[color:var(--color-ivory-100)] active:scale-[0.98] disabled:cursor-not-allowed disabled:opacity-50 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[color:var(--color-brass-500)]";
const stepBtn =
  "grid size-8 place-items-center rounded-lg border border-[color:var(--color-wood-700)]/40 bg-[color:var(--color-ivory-100)] text-base font-bold transition hover:brightness-105 disabled:cursor-not-allowed disabled:opacity-40 focus-visible:outline focus-visible:outline-2 focus-visible:outline-[color:var(--color-brass-500)]";

export default function LobbySettings({ room, me, canStart, onEmit, onToast }: LobbySettingsProps) {
  const isHost = room.hostId === me;
  const seated = room.players.some((seat) => seat.userId === me);
  const mySeat = room.players.find((seat) => seat.userId === me);
  const meta = GAME_META[room.gameSlug];
  const currentTheme = getRoomTheme(room.themeId);
  const freeSeats = Math.max(0, room.settings.seatsMax - room.players.length);
  const locked = room.phase !== "LOBBY";

  const [draft, setDraft] = useState<Draft>(() => readDraft(room));
  const [dirty, setDirty] = useState(false);
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<{ text: string; err: boolean } | null>(null);

  useEffect(() => {
    if (!dirty) setDraft(readDraft(room));
  }, [room, dirty]);

  function notify(text: string, err: boolean) {
    setMsg({ text, err });
    if (onToast) onToast(text, err);
  }

  function patch(partial: Partial<Draft>) {
    setDraft((prev) => Object.assign({}, prev, partial));
    setDirty(true);
  }

  async function emit(event: string, payload: unknown, okMessage?: string): Promise<boolean> {
    setBusy(true);
    setMsg(null);
    try {
      const ack = await onEmit(event, payload);
      if (ack && ack.ok === true) {
        if (okMessage) notify(okMessage, false);
        return true;
      }
      const code = ack && ack.ok === false ? ack.error.code : "SEM_RESPOSTA";
      const message = ack && ack.ok === false && ack.error.message ? ack.error.message : code;
      notify(message, true);
      return false;
    } catch {
      notify("Falha de comunicação com a sala.", true);
      return false;
    } finally {
      setBusy(false);
    }
  }

  async function applySettings() {
    if (!isHost) return;
    if (draft.seatsMax < room.players.length) {
      notify("Há mais jogadores sentados do que o novo limite.", true);
      return;
    }
    const payload: Record<string, unknown> = {
      seatsMax: clamp(draft.seatsMax, 2, 8),
      allowSpectators: draft.allowSpectators,
    };
    if (room.gameSlug === "forca") {
      payload.rounds = clamp(draft.rounds, 1, 10);
      payload.maxErrors = clamp(draft.maxErrors, 4, 10);
      payload.difficulty = draft.difficulty;
      payload.turnSeconds = clamp(draft.turnSeconds, 10, 60);
    } else if (room.gameSlug === "stop") {
      const categories = parseCategories(draft.categories);
      if (!categories) {
        notify("Use de 2 a 12 categorias, com até 24 caracteres cada.", true);
        return;
      }
      payload.rounds = clamp(draft.rounds, 1, 10);
      payload.roundSeconds = clamp(draft.roundSeconds, 30, 180);
      payload.reviewSeconds = clamp(draft.reviewSeconds, 10, 60);
      payload.categories = categories;
      payload.minAnswers = clamp(draft.minAnswers, 0, categories.length);
    } else {
      payload.pairs = clamp(draft.pairs, 6, 24);
      payload.difficulty = draft.difficulty;
      payload.turnSeconds = clamp(draft.turnSeconds, 10, 60);
    }
    const ok = await emit("lobby:settings", { settings: payload }, "Configurações aplicadas.");
    if (ok) setDirty(false);
  }

  async function chooseTheme(themeId: RoomThemeId) {
    if (!isHost || busy || themeId === room.themeId) return;
    await emit("lobby:theme", { themeId }, "Tema da sala atualizado.");
  }

  async function randomTheme() {
    if (!isHost || busy) return;
    const options = ROOM_THEMES.filter((theme) => theme.id !== room.themeId);
    const pick = options[Math.floor(Math.random() * options.length)];
    await chooseTheme(pick.id);
  }

  function exportTheme() {
    const payload = { id: currentTheme.id, name: currentTheme.name, vars: currentTheme.vars };
    const blob = new Blob([JSON.stringify(payload, null, 2)], { type: "application/json" });
    const url = URL.createObjectURL(blob);
    const anchor = document.createElement("a");
    anchor.href = url;
    anchor.download = "tema-" + currentTheme.id + ".json";
    anchor.click();
    window.setTimeout(() => URL.revokeObjectURL(url), 2000);
    notify("Tema exportado como JSON.", false);
  }

  const categoryCount = parseCategories(draft.categories)?.length ?? 12;

  function difficultySelect(notes: Record<Difficulty, string>) {
    return (
      <div>
        <div className="flex items-center justify-between gap-3">
          <label htmlFor="difficulty" className={labelCls}>
            Dificuldade
          </label>
          <select
            id="difficulty"
            className="input-wood max-w-40"
            value={draft.difficulty}
            aria-describedby="difficulty-note"
            onChange={(event) => patch({ difficulty: normalizeDifficulty(event.target.value, draft.difficulty) })}
          >
            {DIFFICULTIES.map((level) => (
              <option key={level} value={level}>
                {DIFFICULTY_LABELS[level]}
              </option>
            ))}
          </select>
        </div>
        <p id="difficulty-note" className={"mt-1 " + mutedCls}>
          {notes[draft.difficulty]}
        </p>
      </div>
    );
  }

  function stepper(
    label: string,
    value: number,
    min: number,
    max: number,
    step: number,
    onChange: (next: number) => void
  ) {
    return (
      <div className="flex items-center justify-between gap-3">
        <span className={labelCls}>{label}</span>
        <div className="flex items-center gap-2">
          <button
            type="button"
            className={stepBtn}
            disabled={!isHost || busy || locked || value <= min}
            onClick={() => onChange(clamp(value - step, min, max))}
            aria-label={"Diminuir " + label}
          >
            −
          </button>
          <span className="min-w-10 text-center text-sm font-bold">{value}</span>
          <button
            type="button"
            className={stepBtn}
            disabled={!isHost || busy || locked || value >= max}
            onClick={() => onChange(clamp(value + step, min, max))}
            aria-label={"Aumentar " + label}
          >
            +
          </button>
        </div>
      </div>
    );
  }

  return (
    <section className="card-wood p-4 sm:p-5" style={{ color: "var(--color-ink)" }} aria-label="Configurações da sala">
      <div className="flex flex-wrap items-center gap-2">
        <h2 className={headingCls}>Mesa · {meta.name}</h2>
        <span className="ml-auto rounded-full border border-[color:var(--color-wood-700)]/40 px-2.5 py-0.5 text-[11px] font-semibold">
          Tema: {currentTheme.name}
        </span>
        {dirty && (
          <span className="rounded-full bg-[color:var(--color-brass-500)]/20 px-2.5 py-0.5 text-[11px] font-semibold">
            Alterações pendentes
          </span>
        )}
      </div>

      {!isHost && (
        <p className="mt-2 rounded-lg bg-[color:var(--color-brass-500)]/10 px-3 py-2 text-xs">
          Apenas o anfitrião altera regras e tema. Você pode reagir e, se houver lugar, sentar à mesa.
        </p>
      )}
      {isHost && locked && (
        <p className="mt-2 rounded-lg bg-[color:var(--color-brass-500)]/10 px-3 py-2 text-xs">
          Partida em andamento: as regras só podem mudar no lobby.
        </p>
      )}

      <div className="mt-4">
        <h3 className={labelCls}>Tema da sala</h3>
        <div className="mt-2 grid grid-cols-4 gap-2" role="group" aria-label="Temas disponíveis">
          {ROOM_THEMES.map((theme) => {
            const active = theme.id === room.themeId;
            return (
              <button
                key={theme.id}
                type="button"
                disabled={!isHost || busy}
                aria-pressed={active}
                onClick={() => chooseTheme(theme.id)}
                title={theme.name}
                className={
                  "flex flex-col items-center gap-1.5 rounded-xl border-2 px-1 py-2 transition focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[color:var(--color-brass-500)] " +
                  (active
                    ? "border-[color:var(--color-glow)] bg-[color:var(--color-ivory-100)]"
                    : "border-transparent bg-[color:var(--color-ivory-100)]/60 hover:border-[color:var(--color-wood-700)]/40") +
                  (!isHost || busy ? " cursor-not-allowed opacity-60" : "")
                }
              >
                <span className="flex gap-1" aria-hidden="true">
                  <i className="block size-3.5 rounded-full border border-black/20" style={{ background: theme.dots[0] }} />
                  <i className="block size-3.5 rounded-full border border-black/20" style={{ background: theme.dots[1] }} />
                  <i className="block size-3.5 rounded-full border border-black/20" style={{ background: theme.dots[2] }} />
                </span>
                <span className="text-center text-[10px] font-semibold leading-tight">{theme.name}</span>
              </button>
            );
          })}
        </div>
        <div className="mt-2 flex flex-wrap gap-2">
          <button type="button" className={btnGhost} disabled={!isHost || busy} onClick={randomTheme}>
            Tema aleatório
          </button>
          <button type="button" className={btnGhost} onClick={exportTheme}>
            Exportar tema
          </button>
        </div>
      </div>

      <fieldset disabled={!isHost || busy || locked} className="mt-5 space-y-3 border-0 p-0">
        <legend className={headingCls}>Regras da partida</legend>

        {room.gameSlug === "forca" && (
          <>
            {stepper("Rodadas", draft.rounds, 1, 10, 1, (value) => patch({ rounds: value }))}
            {stepper("Erros máximos", draft.maxErrors, 4, 10, 1, (value) => patch({ maxErrors: value }))}
            {difficultySelect(FORCA_LEVELS)}
            <div>
              <div className="flex items-center justify-between">
                <label htmlFor="forcaTurn" className={labelCls}>
                  Tempo por turno
                </label>
                <span className="text-sm font-bold">{draft.turnSeconds}s</span>
              </div>
              <input
                id="forcaTurn"
                type="range"
                min={10}
                max={60}
                step={5}
                value={draft.turnSeconds}
                onChange={(event) => patch({ turnSeconds: Number(event.target.value) })}
                className="mt-1 w-full accent-[color:var(--color-brass-500)]"
              />
            </div>
          </>
        )}

        {room.gameSlug === "stop" && (
          <>
            {stepper("Rodadas", draft.rounds, 1, 10, 1, (value) => patch({ rounds: value }))}
            <div>
              <div className="flex items-center justify-between">
                <label htmlFor="roundSeconds" className={labelCls}>
                  Tempo de preenchimento
                </label>
                <span className="text-sm font-bold">{draft.roundSeconds}s</span>
              </div>
              <input
                id="roundSeconds"
                type="range"
                min={30}
                max={180}
                step={10}
                value={draft.roundSeconds}
                onChange={(event) => patch({ roundSeconds: Number(event.target.value) })}
                className="mt-1 w-full accent-[color:var(--color-brass-500)]"
              />
            </div>
            <div>
              <div className="flex items-center justify-between">
                <label htmlFor="reviewSeconds" className={labelCls}>
                  Tempo de revisão
                </label>
                <span className="text-sm font-bold">{draft.reviewSeconds}s</span>
              </div>
              <input
                id="reviewSeconds"
                type="range"
                min={10}
                max={60}
                step={5}
                value={draft.reviewSeconds}
                onChange={(event) => patch({ reviewSeconds: Number(event.target.value) })}
                className="mt-1 w-full accent-[color:var(--color-brass-500)]"
              />
            </div>
            {stepper("Respostas para poder dizer STOP", Math.min(draft.minAnswers, categoryCount), 0, categoryCount, 1, (value) =>
              patch({ minAnswers: value })
            )}
            <p className={mutedCls}>
              Se ninguém escrever por {STOP_IDLE_SECONDS} segundos, o STOP é liberado sem esse mínimo.
            </p>
            <div>
              <label htmlFor="categories" className={labelCls}>
                Categorias (2 a 12, separadas por vírgula)
              </label>
              <textarea
                id="categories"
                className="input-wood mt-1 min-h-20"
                value={draft.categories}
                onChange={(event) => patch({ categories: event.target.value })}
                spellCheck={false}
              />
            </div>
          </>
        )}

        {room.gameSlug === "memoria" && (
          <>
            {stepper("Pares", draft.pairs, 6, 24, 2, (value) => patch({ pairs: value }))}
            {difficultySelect(MEMORIA_LEVELS)}
            <div>
              <div className="flex items-center justify-between">
                <label htmlFor="memTurn" className={labelCls}>
                  Tempo por turno
                </label>
                <span className="text-sm font-bold">{draft.turnSeconds}s</span>
              </div>
              <input
                id="memTurn"
                type="range"
                min={10}
                max={60}
                step={5}
                value={draft.turnSeconds}
                onChange={(event) => patch({ turnSeconds: Number(event.target.value) })}
                className="mt-1 w-full accent-[color:var(--color-brass-500)]"
              />
            </div>
          </>
        )}

        <div className="my-2 h-px bg-[color:var(--color-wood-700)]/30" />

        {stepper("Lugares à mesa", draft.seatsMax, 2, 8, 1, (value) => patch({ seatsMax: value }))}

        <div className="flex items-center justify-between gap-3">
          <span className={labelCls}>Permitir espectadores</span>
          <button
            type="button"
            role="switch"
            aria-checked={draft.allowSpectators}
            aria-label="Permitir espectadores"
            onClick={() => patch({ allowSpectators: !draft.allowSpectators })}
            className={
              "relative h-6 w-11 rounded-full transition focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[color:var(--color-brass-500)] " +
              (draft.allowSpectators ? "bg-[color:var(--color-brass-500)]" : "bg-[color:var(--color-wood-700)]/40")
            }
          >
            <span
              className={
                "absolute top-0.5 size-5 rounded-full bg-[color:var(--color-ivory-50)] transition-all " +
                (draft.allowSpectators ? "left-[22px]" : "left-0.5")
              }
            />
          </button>
        </div>

        {!draft.allowSpectators && room.spectators.length > 0 && (
          <p className="rounded-lg bg-[color:var(--color-brass-500)]/10 px-3 py-2 text-[11px]">
            Ao aplicar, {room.spectators.length} espectador(es) serão removidos da sala.
          </p>
        )}

        <div className="flex flex-wrap gap-2 pt-1">
          <button type="button" className={btnPrimary} disabled={!isHost || busy || locked || !dirty} onClick={applySettings}>
            {busy ? "Aplicando" : "Aplicar configurações"}
          </button>
          <button
            type="button"
            className={btnGhost}
            disabled={!isHost || busy || !dirty}
            onClick={() => {
              setDraft(readDraft(room));
              setDirty(false);
              setMsg(null);
            }}
          >
            Descartar
          </button>
        </div>
      </fieldset>

      <div className="mt-5">
        <h3 className={headingCls}>Arquibancada</h3>
        <p className={mutedCls}>
          {room.settings.allowSpectators
            ? room.spectators.length + " assistindo · " + freeSeats + " lugar(es) livre(s)"
            : "Espectadores desativados nesta sala."}
        </p>

        {room.settings.allowSpectators && room.spectators.length > 0 && (
          <ul className="mt-2 flex flex-wrap gap-2">
            {room.spectators.map((spectator) => (
              <li
                key={spectator.userId}
                className="flex items-center gap-2 rounded-full border border-[color:var(--color-wood-700)]/40 bg-[color:var(--color-ivory-100)] px-3 py-1 text-xs font-semibold"
              >
                <span aria-hidden="true">{spectator.displayName.trim().charAt(0).toUpperCase() || "?"}</span>
                <span className="max-w-28 truncate">{spectator.displayName}</span>
                {spectator.userId === me && <span className="text-[10px] opacity-70">(você)</span>}
                {isHost && spectator.userId !== me && freeSeats > 0 && (
                  <button
                    type="button"
                    className="rounded-full bg-[color:var(--color-brass-500)] px-2 py-0.5 text-[10px] font-bold text-[color:var(--color-ink)] disabled:opacity-50"
                    disabled={busy}
                    onClick={() =>
                      emit("lobby:promote", { userId: spectator.userId }, spectator.displayName + " foi convidado a sentar.")
                    }
                  >
                    convidar
                  </button>
                )}
              </li>
            ))}
          </ul>
        )}

        <div className="mt-3 flex flex-wrap gap-2">
          {seated ? (
            <button
              type="button"
              className={btnGhost}
              disabled={busy || !room.settings.allowSpectators}
              onClick={() => emit("room:watch", {}, "Você foi para a arquibancada.")}
            >
              Assistir como espectador
            </button>
          ) : (
            <button
              type="button"
              className={btnPrimary}
              disabled={busy || freeSeats === 0}
              onClick={() => emit("room:sit", {}, "Você sentou à mesa.")}
            >
              Sentar à mesa
            </button>
          )}
        </div>
      </div>

      <div className="mt-5 flex flex-wrap gap-2">
        <button
          type="button"
          className={btnGhost}
          disabled={busy || !seated}
          onClick={() => emit("lobby:ready", { ready: !(mySeat && mySeat.ready) })}
        >
          {mySeat && mySeat.ready ? "Cancelar prontidão" : "Estou pronto"}
        </button>
        {isHost && room.phase === "LOBBY" && (
          <button type="button" className={btnPrimary} disabled={busy || !canStart} onClick={() => emit("game:start", {})}>
            Iniciar partida
          </button>
        )}
        {isHost && room.phase === "ENDED" && (
          <button type="button" className={btnPrimary} disabled={busy} onClick={() => emit("match:restart", {}, "Revanche iniciada.")}>
            Jogar revanche
          </button>
        )}
      </div>

      {!canStart && room.phase === "LOBBY" && (
        <p className={mutedCls}>
          Todos os jogadores conectados precisam estar prontos (mínimo de {meta.minPlayers}).
        </p>
      )}

      {msg && (
        <p
          role={msg.err ? "alert" : "status"}
          className={
            "mt-3 rounded-lg px-3 py-2 text-sm " +
            (msg.err ? "bg-[color:var(--color-brass-500)]/15" : "bg-[color:var(--color-felt-500)]/15")
          }
        >
          {msg.text}
        </p>
      )}
    </section>
  );
}