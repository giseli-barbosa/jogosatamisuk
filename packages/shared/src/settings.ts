// packages/shared/src/settings.ts
import type { RoomSettings } from "./domain";
import { GAME_META, normalizeDifficulty, STOP_DEFAULT_CATEGORIES, type GameSlug } from "./games";

/** Faixa aceita em cada regra numérica. O servidor aplica e a tela usa a mesma. */
export const SETTING_RANGES = {
  rounds: [1, 10],
  maxErrors: [4, 10],
  turnSeconds: [10, 60],
  roundSeconds: [30, 180],
  reviewSeconds: [10, 60],
  minAnswers: [0, 12],
  pairs: [6, 24],
} as const;

export type NumericSetting = keyof typeof SETTING_RANGES;

export const CATEGORY_LIMITS = { min: 2, max: 12, length: 24 } as const;
export const MIN_SEATS = 2;

function toInteger(value: unknown, fallback: number, min: number, max: number): number {
  const parsed = typeof value === "number" || typeof value === "string" ? Number(value) : NaN;
  return Math.max(min, Math.min(max, Math.floor(Number.isFinite(parsed) ? parsed : fallback)));
}

/**
 * Limpa a lista de categorias do Stop: sem vazias, sem repetidas e sem nomes que todo objeto do
 * JavaScript já tem ("constructor", "toString"), porque a categoria vira chave de objeto.
 */
export function cleanCategories(value: unknown): string[] {
  if (!Array.isArray(value)) return [];
  const seen = new Set<string>();
  const out: string[] = [];
  for (const item of value) {
    if (typeof item !== "string") continue;
    const name = item.trim().slice(0, CATEGORY_LIMITS.length).trim();
    const key = name.toLowerCase();
    if (!name || name in {} || seen.has(key)) continue;
    seen.add(key);
    out.push(name);
  }
  return out;
}

/**
 * A configuração completa e válida de uma sala. Só saem as regras que o jogo tem.
 * O que falta ou não faz sentido fica como em `current`, ou no padrão do jogo.
 */
export function normalizeSettings(
  gameSlug: GameSlug,
  raw: Record<string, unknown>,
  current?: RoomSettings
): RoomSettings {
  const { defaults, maxPlayers } = GAME_META[gameSlug];
  const base: Record<string, unknown> = { allowSpectators: true, seatsMax: maxPlayers, ...defaults, ...current };
  const settings: RoomSettings = {
    allowSpectators: typeof raw.allowSpectators === "boolean" ? raw.allowSpectators : base.allowSpectators === true,
    seatsMax: toInteger(raw.seatsMax, Number(base.seatsMax), MIN_SEATS, maxPlayers),
  };
  if ("difficulty" in defaults) {
    settings.difficulty = normalizeDifficulty(raw.difficulty, normalizeDifficulty(base.difficulty, "MEDIA"));
  }
  if ("categories" in defaults) {
    const list = cleanCategories(raw.categories).slice(0, CATEGORY_LIMITS.max);
    settings.categories = list.length >= CATEGORY_LIMITS.min ? list : (current?.categories as string[]) ?? STOP_DEFAULT_CATEGORIES.slice();
  }
  for (const key of Object.keys(SETTING_RANGES) as NumericSetting[]) {
    if (!(key in defaults)) continue;
    const [min, max] = SETTING_RANGES[key];
    const limit = key === "minAnswers" ? (settings.categories as string[]).length : max;
    settings[key] = toInteger(raw[key], Number(base[key]), min, limit);
  }
  return settings;
}
