// packages/shared/src/games.ts
export const GAME_SLUGS = ["forca", "stop", "memoria"] as const;

export type GameSlug = (typeof GAME_SLUGS)[number];

export interface GameMeta {
  name: string;
  minPlayers: number;
  maxPlayers: number;
  defaults: Record<string, unknown>;
}

export const STOP_DEFAULT_CATEGORIES: string[] = [
  "Nome",
  "Cidade",
  "Animal",
  "Fruta",
  "Cor",
  "Objeto",
  "Profissão",
  "Comida",
];

export const DIFFICULTIES = ["MUITO_FACIL", "FACIL", "MEDIA", "DIFICIL", "MUITO_DIFICIL"] as const;

export type Difficulty = (typeof DIFFICULTIES)[number];

export const DIFFICULTY_LABELS: Record<Difficulty, string> = {
  MUITO_FACIL: "Muito fácil",
  FACIL: "Fácil",
  MEDIA: "Média",
  DIFICIL: "Difícil",
  MUITO_DIFICIL: "Muito difícil",
};

/** Desenhos e cores da Memória, do nível Média em diante. */
export const MEMORIA_FIGURES = ["robo", "gato", "casa"] as const;

export type MemoriaFigure = (typeof MEMORIA_FIGURES)[number];

export const MEMORIA_COLORS = [
  "#d64545",
  "#3f74c9",
  "#e3c02f",
  "#4aa35a",
  "#8a56c2",
  "#e8872b",
  "#2aa5a5",
  "#e07bb0",
] as const;

export function normalizeDifficulty(value: unknown, fallback: Difficulty): Difficulty {
  return DIFFICULTIES.find((level) => level === value) ?? fallback;
}

/** Sem ninguém escrever por este tempo, o mínimo de respostas do STOP deixa de valer. */
export const STOP_IDLE_SECONDS = 20;

/** Compara respostas do Stop: ignora acento, maiúscula e espaço repetido. */
export function normalizeAnswer(value: string): string {
  return value
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/\s+/g, " ")
    .trim();
}

export const GAME_META: Record<GameSlug, GameMeta> = {
  forca: {
    name: "Forca",
    minPlayers: 2,
    maxPlayers: 8,
    defaults: {
      rounds: 3,
      maxErrors: 6,
      difficulty: "MEDIA",
      turnSeconds: 45,
    },
  },
  stop: {
    name: "Stop / Adedonha",
    minPlayers: 2,
    maxPlayers: 8,
    defaults: {
      rounds: 5,
      roundSeconds: 90,
      reviewSeconds: 30,
      minAnswers: 5,
      categories: STOP_DEFAULT_CATEGORIES,
    },
  },
  memoria: {
    name: "Jogo da Memória",
    minPlayers: 1,
    maxPlayers: 6,
    defaults: {
      rounds: 1,
      pairs: 12,
      difficulty: "FACIL",
      turnSeconds: 30,
    },
  },
};

export function isGameSlug(value: unknown): value is GameSlug {
  return typeof value === "string" && (GAME_SLUGS as readonly string[]).includes(value);
}

export const DEFAULT_ROOM_SETTINGS = {
  allowSpectators: true,
  seatsMax: 6,
};

export const REACTION_IDS = ["clap", "laugh", "fire", "heart", "shock", "gg", "think", "boo"] as const;

export type ReactionId = (typeof REACTION_IDS)[number];

export const ROOM_CODE_ALPHABET = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";

export const ROOM_CODE_LENGTH = 6;