// apps/web/src/components/lobby/LobbySettings.tsx
"use client";

import { useEffect, useRef, useState, type RefObject } from "react";
import {
  C2S,
  CATEGORY_LIMITS,
  cleanCategories,
  DIFFICULTIES,
  DIFFICULTY_LABELS,
  GAME_META,
  MIN_SEATS,
  SETTING_RANGES,
  STOP_IDLE_SECONDS,
  type Ack,
  type Difficulty,
  type NumericSetting,
  type RoomSnapshot,
  type RoomThemeId,
  type Spectator,
} from "@jogos/shared";
import ConfirmButton from "@/components/ui/ConfirmButton";
import type { RoomSettingsControl } from "@/hooks/useRoomSettings";
import { codeText } from "@/lib/messages";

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
      "--color-on-brass": "#fffdf6",
      "--color-rule": "#4a3820",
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
  /** Rodada na mesa. `phase`: só no Stop. `over`: os pontos já foram contados. */
  round: { index: number; phase?: string; over: boolean } | null;
  me: string | null;
  rules: RoomSettingsControl;
  /** Fica `true` enquanto a lista de categorias digitada não for a da sala. */
  unsaved: RefObject<boolean>;
  onEmit: (event: string, payload: unknown) => Promise<Ack<unknown>>;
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

export default function LobbySettings({ room, round, me, rules, unsaved, onEmit, onToast }: LobbySettingsProps) {
  const isHost = room.hostId === me;
  const seated = room.players.some((seat) => seat.userId === me);
  const meta = GAME_META[room.gameSlug];
  const currentTheme = getRoomTheme(room.themeId);
  const freeSeats = Math.max(0, room.settings.seatsMax - room.players.length);
  const locked = room.phase === "PLAYING";
  const hostName = [...room.players, ...room.spectators].find((entry) => entry.userId === room.hostId)?.displayName;
  const { settings, saving, change } = rules;
  const difficulty = settings.difficulty as Difficulty;
  const savedCategories = Array.isArray(settings.categories) ? (settings.categories as string[]) : [];

  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<{ text: string; err: boolean } | null>(null);
  // Texto das categorias enquanto o anfitrião digita; `null` mostra o que vale na sala.
  const [categoriesText, setCategoriesText] = useState<string | null>(null);
  const [categoriesError, setCategoriesError] = useState("");
  const [askEvict, setAskEvict] = useState(false);

  // Quem não pode mais editar não fica com um texto que a sala não tem.
  const canEdit = isHost && !locked;
  const editable = useRef(canEdit);
  editable.current = canEdit;
  useEffect(() => {
    if (canEdit) return;
    unsaved.current = false;
    setCategoriesText(null);
    setCategoriesError("");
    setAskEvict(false);
  }, [canEdit, unsaved]);

  useEffect(
    () => () => {
      editable.current = false;
      unsaved.current = false;
    },
    [unsaved]
  );

  const watchers = room.spectators.filter((entry) => entry.userId !== me);
  const watching = room.spectators.length > watchers.length;
  useEffect(() => {
    if (watchers.length === 0) setAskEvict(false);
  }, [watchers.length]);

  function notify(text: string, err: boolean) {
    setMsg({ text, err });
    if (onToast) onToast(text, err);
  }

  async function emit(event: string, payload: unknown, okMessage?: string): Promise<void> {
    setBusy(true);
    setMsg(null);
    const ack = await onEmit(event, payload);
    setBusy(false);
    if (!ack.ok) notify(ack.error.message || codeText(ack.error.code), true);
    else if (okMessage) notify(okMessage, false);
  }

  function dropCategories() {
    unsaved.current = false;
    setCategoriesText(null);
    setCategoriesError("");
  }

  async function saveCategories() {
    if (categoriesText === null) {
      unsaved.current = false;
      return;
    }
    const list = cleanCategories(categoriesText.split(/[,;\n]/));
    if (list.length < CATEGORY_LIMITS.min || list.length > CATEGORY_LIMITS.max) {
      unsaved.current = true;
      setCategoriesError("Não salvo: use de " + CATEGORY_LIMITS.min + " a " + CATEGORY_LIMITS.max + " categorias diferentes.");
      return;
    }
    unsaved.current = false;
    setCategoriesError("");
    const current = room.settings.categories;
    if ((Array.isArray(current) && list.join("|") === current.join("|")) || (await change({ categories: list }))) {
      // Se a pessoa já voltou a digitar, o texto novo fica.
      setCategoriesText((text) => (text === categoriesText ? null : text));
      return;
    }
    if (!editable.current) return;
    unsaved.current = true;
    setCategoriesError("Não salvo. O texto continua aqui: toque no campo e saia dele para tentar de novo.");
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

  const difficultySelect = (notes: Record<Difficulty, string>) => (
    <div>
      <div className="flex items-center justify-between gap-3">
        <label htmlFor="difficulty" className={labelCls}>
          Dificuldade
        </label>
        <select
          id="difficulty"
          className="input-wood max-w-40"
          value={difficulty}
          aria-describedby="difficulty-note"
          onChange={(event) => change({ difficulty: event.target.value })}
        >
          {DIFFICULTIES.map((level) => (
            <option key={level} value={level}>
              {DIFFICULTY_LABELS[level]}
            </option>
          ))}
        </select>
      </div>
      <p id="difficulty-note" className={"mt-1 " + mutedCls}>
        {notes[difficulty]}
      </p>
    </div>
  );

  function stepper(label: string, key: NumericSetting | "seatsMax", min: number, max: number, step = 1) {
    const value = Number(settings[key]);
    const move = (next: number) => change({ [key]: Math.max(min, Math.min(max, next)) });
    return (
      <div className="flex items-center justify-between gap-3">
        <span className={labelCls}>{label}</span>
        <div className="flex items-center gap-2">
          <button type="button" className={stepBtn} disabled={value <= min} onClick={() => move(value - step)} aria-label={"Diminuir " + label}>
            −
          </button>
          <span className="min-w-10 text-center text-sm font-bold">{value}</span>
          <button type="button" className={stepBtn} disabled={value >= max} onClick={() => move(value + step)} aria-label={"Aumentar " + label}>
            +
          </button>
        </div>
      </div>
    );
  }

  function slider(label: string, key: NumericSetting, step: number) {
    const [min, max] = SETTING_RANGES[key];
    return (
      <div>
        <div className="flex items-center justify-between">
          <label htmlFor={key} className={labelCls}>
            {label}
          </label>
          <span className="text-sm font-bold">{Number(settings[key])}s</span>
        </div>
        <input
          id={key}
          type="range"
          min={min}
          max={max}
          step={step}
          value={Number(settings[key])}
          onChange={(event) => change({ [key]: Number(event.target.value) })}
          className="mt-1 w-full accent-[color:var(--color-brass-500)]"
        />
      </div>
    );
  }

  let note = "Só " + (hostName ?? "o anfitrião") + " muda as regras e o tema. O que mudar aparece aqui na hora.";
  if (locked) note = "Partida em andamento: as regras só mudam entre uma partida e outra.";
  else if (isHost) note = saving ? "Salvando..." : "Cada mudança vale na hora para todos na sala.";

  return (
    <section className="card-wood p-4 sm:p-5" style={{ color: "var(--color-ink)" }} aria-label="Configurações da sala">
      <div className="flex flex-wrap items-center gap-2">
        <h2 className={headingCls}>Mesa · {meta.name}</h2>
        <span className="ml-auto rounded-full border border-[color:var(--color-wood-700)]/40 px-2.5 py-0.5 text-[11px] font-semibold">
          Tema: {currentTheme.name}
        </span>
      </div>

      <p className="mt-2 rounded-lg bg-[color:var(--color-brass-500)]/10 px-3 py-2 text-xs">{note}</p>

      {isHost && locked && (
        <div className="mt-3 flex flex-wrap gap-2">
          {round && (
            <ConfirmButton
              label="Encerrar rodada"
              confirmLabel={round.phase === "ANSWERING" ? "Parar e ir para a revisão?" : "Encerrar e contar os pontos?"}
              // Sem `busy`: desligar o botão durante o envio tiraria dele o foco do teclado.
              disabled={round.over}
              onConfirm={() =>
                void emit(
                  C2S.ROUND_FORCE_END,
                  { roundIndex: round.index, phase: round.phase },
                  round.phase === "ANSWERING" ? "Respostas encerradas." : "Rodada encerrada."
                )
              }
            />
          )}
          <ConfirmButton
            label="Encerrar partida"
            confirmLabel="Encerrar para todos?"
            disabled={busy}
            onConfirm={() => void emit(C2S.MATCH_END, {}, "Partida encerrada.")}
          />
        </div>
      )}

      <fieldset disabled={!canEdit} className="mt-5 space-y-3 border-0 p-0">
        <legend className={headingCls}>Regras da partida</legend>

        {room.gameSlug === "forca" && (
          <>
            {difficultySelect(FORCA_LEVELS)}
            {stepper("Rodadas", "rounds", ...SETTING_RANGES.rounds)}
            {stepper("Erros máximos", "maxErrors", ...SETTING_RANGES.maxErrors)}
            {slider("Tempo por jogada", "turnSeconds", 5)}
          </>
        )}

        {room.gameSlug === "stop" && (
          <>
            {stepper("Rodadas", "rounds", ...SETTING_RANGES.rounds)}
            {slider("Tempo de preenchimento", "roundSeconds", 10)}
            {slider("Tempo de revisão", "reviewSeconds", 5)}
            {stepper("Mínimo de respostas para o STOP", "minAnswers", 0, savedCategories.length)}
            <p className={mutedCls}>
              Se ninguém escrever por {STOP_IDLE_SECONDS} segundos, o STOP é liberado sem esse mínimo.
            </p>
            <div>
              <label htmlFor="categories" className={labelCls}>
                Categorias ({CATEGORY_LIMITS.min} a {CATEGORY_LIMITS.max}, separadas por vírgula)
              </label>
              <textarea
                id="categories"
                className="input-wood mt-1 min-h-20"
                value={categoriesText ?? savedCategories.join(", ")}
                onChange={(event) => setCategoriesText(event.target.value)}
                onBlur={saveCategories}
                aria-invalid={categoriesError !== ""}
                aria-describedby="categories-note"
                spellCheck={false}
              />
              <p id="categories-note" role={categoriesError ? "alert" : undefined} className={categoriesError ? "text-xs font-bold" : mutedCls}>
                {categoriesError || (canEdit ? "Salva ao sair do campo." : "")}
              </p>
              {categoriesError && (
                <button
                  type="button"
                  className={btnGhost + " mt-2"}
                  // Sem isto, o campo perde o foco antes do clique e salva o texto que se quer descartar.
                  onMouseDown={(event) => event.preventDefault()}
                  onClick={dropCategories}
                >
                  Voltar à lista da sala
                </button>
              )}
            </div>
          </>
        )}

        {room.gameSlug === "memoria" && (
          <>
            {difficultySelect(MEMORIA_LEVELS)}
            {stepper("Pares", "pairs", ...SETTING_RANGES.pairs, 2)}
            {slider("Tempo por jogada", "turnSeconds", 5)}
          </>
        )}

        <div className="my-2 h-px bg-[color:var(--color-wood-700)]/30" />

        {stepper("Lugares à mesa", "seatsMax", Math.max(MIN_SEATS, room.players.length), meta.maxPlayers)}

        <div className="flex items-center justify-between gap-3">
          <span className={labelCls}>Permitir espectadores</span>
          <button
            type="button"
            role="switch"
            aria-checked={settings.allowSpectators}
            aria-label="Permitir espectadores"
            onClick={() => {
              if (settings.allowSpectators && watching) {
                notify("Sente-se à mesa antes de desativar os espectadores.", true);
              } else if (settings.allowSpectators && watchers.length > 0) setAskEvict(true);
              else void change({ allowSpectators: !settings.allowSpectators });
            }}
            className={
              "relative h-6 w-11 rounded-full transition focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[color:var(--color-brass-500)] " +
              (settings.allowSpectators ? "bg-[color:var(--color-brass-500)]" : "bg-[color:var(--color-wood-700)]/40")
            }
          >
            <span
              className={
                "absolute top-0.5 size-5 rounded-full bg-[color:var(--color-ivory-50)] transition-all " +
                (settings.allowSpectators ? "left-[22px]" : "left-0.5")
              }
            />
          </button>
        </div>

        {askEvict && settings.allowSpectators && watchers.length > 0 && (
          <div role="alert" className="rounded-lg bg-[color:var(--color-brass-500)]/10 px-3 py-2 text-xs">
            <p>Quem está assistindo sai da sala: {watchers.map((entry) => entry.displayName).join(", ")}.</p>
            <div className="mt-2 flex flex-wrap gap-2">
              <button
                type="button"
                className={btnPrimary}
                onClick={() => {
                  setAskEvict(false);
                  void change({ allowSpectators: false });
                }}
              >
                Desativar e tirar
              </button>
              <button type="button" className={btnGhost} onClick={() => setAskEvict(false)}>
                Manter
              </button>
            </div>
          </div>
        )}
      </fieldset>

      <div className="mt-5">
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
                    className="rounded-full bg-[color:var(--color-brass-500)] px-2 py-0.5 text-[10px] font-bold text-[color:var(--color-on-brass,var(--color-ink))] disabled:opacity-50"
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
              disabled={busy || !room.settings.allowSpectators || (locked && room.players.length === 1)}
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