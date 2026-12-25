// apps/server/src/plugins/memoria/faces.ts
import { MEMORIA_COLORS, MEMORIA_FIGURES, type Difficulty } from "@jogos/shared";

const OBJECTS = Array.from("🍎🚗⚽🎈🌵🍄🌙⭐🍀🎸🚲🚀🌻🍕🎁🔑🎩👑🍉🔔📷🍦🌽🚂⛵⏰💡🎲🌈🔥👓⚓🎯🍩🍌🎺");
const ANIMALS = Array.from("🐶🐱🦊🐻🐼🐨🦁🐸🐵🦄🐝🦋🐢🐙🦀🐬🦉🦜🐞🐯🐷🐰🐮🐔🐧🐘🐴🐍🐊🐌🐳🦆🐭");

/** Cada desenho tem 5 detalhes, e cada detalhe tem 3 variações. */
const DETAILS = 5;
const VARIANTS = 3;

type RandomInt = (maxExclusive: number) => number;

export function shuffle<T>(items: T[], int: RandomInt): T[] {
  const out = items.slice();
  for (let i = out.length - 1; i > 0; i -= 1) {
    const j = int(i + 1);
    [out[i], out[j]] = [out[j], out[i]];
  }
  return out;
}

/** Combinações em que duas quaisquer diferem em 2 detalhes ou mais: a soma é múltipla de 3. */
function distantDetails(count: number, int: RandomInt): string[] {
  const all: string[] = [];
  for (let n = 0; n < VARIANTS ** DETAILS; n += 1) {
    const digits = n.toString(VARIANTS).padStart(DETAILS, "0");
    if (Array.from(digits).reduce((sum, digit) => sum + Number(digit), 0) % VARIANTS === 0) all.push(digits);
  }
  return shuffle(all, int).slice(0, count);
}

/** Combinações em que cada uma tem outra que difere em um detalhe só. */
function nearDetails(count: number, int: RandomInt): string[] {
  const picked = [Array.from({ length: DETAILS }, () => int(VARIANTS)).join("")];
  while (picked.length < count) {
    // Troca um detalhe de uma já escolhida, entre as trocas que ainda dão um desenho novo.
    const options = picked.flatMap((base) =>
      Array.from({ length: DETAILS * (VARIANTS - 1) }, (_, i) => {
        const at = i % DETAILS;
        const value = (Number(base[at]) + 1 + Math.floor(i / DETAILS)) % VARIANTS;
        return base.slice(0, at) + value + base.slice(at + 1);
      })
    ).filter((details) => !picked.includes(details));
    picked.push(options[int(options.length)]);
  }
  return picked;
}

/** Uma figura por par: um emoji ou `figura:cor:detalhes`, como `robo:3:01201`. */
export function pickFaces(level: Difficulty, pairs: number, int: RandomInt): string[] {
  if (level === "MUITO_FACIL") return shuffle(OBJECTS, int).slice(0, pairs);
  if (level === "FACIL") return shuffle(ANIMALS, int).slice(0, pairs);

  const figure = MEMORIA_FIGURES[int(MEMORIA_FIGURES.length)];
  const color = int(MEMORIA_COLORS.length);
  const details = level === "MUITO_DIFICIL" ? nearDetails(pairs, int) : distantDetails(pairs, int);
  return details.map((code, index) => {
    const shade = level === "MEDIA" ? (color + index) % MEMORIA_COLORS.length : color;
    return figure + ":" + shade + ":" + code;
  });
}
