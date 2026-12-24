// apps/server/src/plugins/forca/words.ts
export type ForcaDifficulty = "FACIL" | "MEDIA" | "DIFICIL";

export const FORCA_DIFFICULTIES: ForcaDifficulty[] = ["FACIL", "MEDIA", "DIFICIL"];

const FACIL: string[] = [
  "CASA",
  "BOLA",
  "GATO",
  "LIVRO",
  "MESA",
  "PORTA",
  "VERDE",
  "PRAIA",
  "NOITE",
  "FESTA",
  "CARRO",
  "LEITE",
  "PEDRA",
  "FLOR",
  "NUVEM",
  "SAPO",
  "LUZ",
  "UVA",
  "PATO",
  "BOLO",
  "FACA",
  "DADO",
  "SINO",
  "TREM",
  "BARCO",
  "PONTE",
  "CHAVE",
  "FILME",
  "SABAO",
  "LIMAO",
  "MELAO",
  "COLHER",
  "BANANA",
  "JANELA",
  "SAPATO",
];

const MEDIA: string[] = [
  "CADEIRA",
  "FOGUEIRA",
  "TESOURO",
  "CACHORRO",
  "ESTRELA",
  "JARDIM",
  "MONTANHA",
  "BICICLETA",
  "ABACAXI",
  "CHUVEIRO",
  "TARTARUGA",
  "VIOLAO",
  "PIRATA",
  "CASTELO",
  "ESCADA",
  "MARTELO",
  "GIRAFA",
  "MACACO",
  "CAMISA",
  "FAROL",
  "ILHA",
  "SELVA",
  "TUCANO",
  "JACARE",
  "CORUJA",
  "FORMIGA",
  "CENOURA",
  "BETERRABA",
  "PIPOCA",
  "GELADEIRA",
  "TOMADA",
  "RELOGIO",
  "ESPELHO",
  "BIBLIOTECA",
  "COMPUTADOR",
  "TELEFONE",
  "VAGALUME",
  "CATAVENTO",
  "SERPENTINA",
  "ZODIACO",
];

const DIFICIL: string[] = [
  "LABIRINTO",
  "ASTRONAUTA",
  "CAMALEAO",
  "ORQUIDEA",
  "HIPOPOTAMO",
  "CRIPTOGRAFIA",
  "METAMORFOSE",
  "EQUILIBRISTA",
  "ARQUITETURA",
  "CONSTELACAO",
  "FERMENTACAO",
  "PARALELEPIPEDO",
  "ORNITORRINCO",
  "ESTALAGMITE",
  "ALQUIMIA",
  "ESFINGE",
  "AVALANCHE",
  "QUIMERA",
  "TRANSLUCIDO",
  "AMPULHETA",
  "BAROMETRO",
  "CALEIDOSCOPIO",
  "DINOSSAURO",
  "RENASCENCA",
  "PANGOLIM",
  "XADREZ",
  "TRAVESSEIRO",
  "PARAFUSO",
  "LABIRINTICO",
  "SUBTERRANEO",
];

export const WORDS: Record<ForcaDifficulty, string[]> = {
  FACIL,
  MEDIA,
  DIFICIL,
};

export function wordsFor(difficulty: string): string[] {
  if (difficulty === "FACIL") return FACIL;
  if (difficulty === "DIFICIL") return DIFICIL;
  return MEDIA;
}

export function normalizeDifficulty(value: unknown): ForcaDifficulty {
  if (value === "FACIL" || value === "MEDIA" || value === "DIFICIL") return value;
  return "MEDIA";
}