import { DIFFICULTY_LABELS, normalizeSettings, type Difficulty, type GameSlug, type RoomSettings } from "@jogos/shared";

export interface Rule {
  key: string;
  label: string;
  value: string;
}

/** As regras da sala em palavras, para todos lerem o mesmo. */
export function describeRules(gameSlug: GameSlug, raw: RoomSettings): Rule[] {
  const settings = normalizeSettings(gameSlug, raw);
  const rule = (key: string, label: string, unit = ""): Rule => ({ key, label, value: String(settings[key]) + unit });
  const difficulty = { key: "difficulty", label: "Dificuldade", value: DIFFICULTY_LABELS[settings.difficulty as Difficulty] };
  const turn = rule("turnSeconds", "Tempo por jogada", " s");
  if (gameSlug === "forca") return [difficulty, rule("rounds", "Rodadas"), rule("maxErrors", "Erros máximos"), turn];
  if (gameSlug === "memoria") return [difficulty, rule("pairs", "Pares"), turn];
  return [
    rule("rounds", "Rodadas"),
    rule("roundSeconds", "Tempo para preencher", " s"),
    rule("reviewSeconds", "Tempo de revisão", " s"),
    rule("minAnswers", "Mínimo para o STOP"),
    { key: "categories", label: "Categorias", value: (settings.categories as string[]).join(", ") },
  ];
}
