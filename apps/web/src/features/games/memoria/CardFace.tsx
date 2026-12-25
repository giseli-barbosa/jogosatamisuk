// apps/web/src/features/games/memoria/CardFace.tsx
"use client";

import type { ReactNode } from "react";
import { MEMORIA_COLORS, type MemoriaFigure } from "@jogos/shared";

const INK = "#20302a";
const LIGHT = "#fffdf7";
const RED = "#c22f2f";
const GOLD = "#e3a82b";

const EMOJI_FONT = '"Apple Color Emoji", "Segoe UI Emoji", "Noto Color Emoji", sans-serif';

const line = { fill: "none", stroke: INK, strokeWidth: 4, strokeLinecap: "round", strokeLinejoin: "round" } as const;
const solid = { stroke: INK, strokeWidth: 3, strokeLinejoin: "round" } as const;

const FENCE = "M54 92 V80 M63 92 V80 M72 92 V80 M81 92 V80 M52 86 H83";

interface Figure {
  name: string;
  /** Parte fixa do desenho. Os detalhes de `behind` ficam atrás dela e os outros, na frente. */
  body: (color: string) => ReactNode;
  behind: number[];
  /** Cinco detalhes, com três variações cada. */
  details: ((color: string) => ReactNode)[][];
}

const FIGURES: Record<MemoriaFigure, Figure> = {
  robo: {
    name: "robô",
    behind: [0, 1],
    body: (color) => (
      <>
        <rect x="22" y="22" width="56" height="42" rx="8" fill={color} {...solid} />
        <rect x="28" y="66" width="44" height="30" rx="6" fill={color} {...solid} />
      </>
    ),
    details: [
      [
        () => <><path d="M50 22 V10" {...line} /><circle cx="50" cy="8" r="6" fill={RED} {...solid} /></>,
        () => <path d="M36 22 L26 5 M64 22 L74 5" {...line} />,
        () => <path d="M30 22 Q50 -8 70 22 Z" fill={GOLD} {...solid} />,
      ],
      [
        () => <><circle cx="17" cy="43" r="9" fill={GOLD} {...solid} /><circle cx="83" cy="43" r="9" fill={GOLD} {...solid} /></>,
        () => <path d="M22 30 L5 43 L22 56 Z M78 30 L95 43 L78 56 Z" fill={LIGHT} {...solid} />,
        () => <path d="M22 43 H8 V24 M78 43 H92 V24" {...line} />,
      ],
      [
        () => <><circle cx="38" cy="38" r="8" fill={LIGHT} {...solid} /><circle cx="62" cy="38" r="8" fill={LIGHT} {...solid} /></>,
        () => <rect x="29" y="31" width="42" height="13" rx="6" fill={INK} />,
        () => <path d="M31 31 L45 45 M45 31 L31 45 M55 31 L69 45 M69 31 L55 45" {...line} />,
      ],
      [
        () => <path d="M36 52 Q50 64 64 52" {...line} />,
        () => <rect x="34" y="51" width="32" height="9" fill={LIGHT} {...solid} />,
        () => <circle cx="50" cy="55" r="6" fill={INK} />,
      ],
      [
        () => <path d="M50 92 L38 80 Q38 71 45 72 Q49 73 50 77 Q51 73 55 72 Q62 71 62 80 Z" fill={RED} {...solid} />,
        () => <><circle cx="37" cy="81" r="5" fill={INK} /><circle cx="50" cy="81" r="5" fill={INK} /><circle cx="63" cy="81" r="5" fill={INK} /></>,
        () => <path d="M53 70 L41 83 H50 L46 93 L60 79 H51 Z" fill={GOLD} {...solid} />,
      ],
    ],
  },
  gato: {
    name: "gato",
    behind: [0],
    body: (color) => (
      <>
        <ellipse cx="50" cy="50" rx="36" ry="31" fill={color} {...solid} />
        <path d="M45 55 H55 L50 61 Z" fill={INK} />
      </>
    ),
    details: [
      [
        (color) => <path d="M17 44 L16 6 L44 24 Z M83 44 L84 6 L56 24 Z" fill={color} {...solid} />,
        (color) => <><circle cx="24" cy="22" r="14" fill={color} {...solid} /><circle cx="76" cy="22" r="14" fill={color} {...solid} /></>,
        (color) => <path d="M30 24 Q3 14 5 60 Q20 66 28 42 Z M70 24 Q97 14 95 60 Q80 66 72 42 Z" fill={color} {...solid} />,
      ],
      [
        () => <><circle cx="34" cy="44" r="8" fill={LIGHT} {...solid} /><circle cx="34" cy="44" r="3" fill={INK} /><circle cx="66" cy="44" r="8" fill={LIGHT} {...solid} /><circle cx="66" cy="44" r="3" fill={INK} /></>,
        () => <path d="M26 46 Q34 36 42 46 M58 46 Q66 36 74 46" {...line} />,
        () => <><rect x="24" y="36" width="21" height="15" rx="5" fill={INK} /><rect x="55" y="36" width="21" height="15" rx="5" fill={INK} /><path d="M44 41 H56" {...line} /></>,
      ],
      [
        () => <path d="M36 65 Q43 73 50 64 Q57 73 64 65" {...line} />,
        () => <><path d="M38 65 H62" {...line} /><path d="M44 66 V72 Q50 82 56 72 V66 Z" fill={RED} {...solid} /></>,
        () => <circle cx="50" cy="69" r="6" fill={INK} />,
      ],
      [
        () => <path d="M50 21 V33 M41 23 V32 M59 23 V32" {...line} />,
        () => <path d="M50 19 L53 25 L60 26 L55 31 L56 37 L50 34 L44 37 L45 31 L40 26 L47 25 Z" fill={GOLD} {...solid} />,
        () => <path d="M29 26 Q50 12 71 26 L68 34 Q50 22 32 34 Z" fill={LIGHT} {...solid} />,
      ],
      [
        () => <path d="M50 88 L30 78 V98 Z M50 88 L70 78 V98 Z" fill={RED} {...solid} />,
        () => <><path d="M24 80 Q50 92 76 80" {...line} /><circle cx="50" cy="90" r="8" fill={GOLD} {...solid} /></>,
        () => <path d="M20 78 Q50 94 80 78 L82 88 Q50 104 18 88 Z" fill={LIGHT} {...solid} />,
      ],
    ],
  },
  casa: {
    name: "casa",
    behind: [1],
    body: (color) => <rect x="18" y="44" width="64" height="50" fill={color} {...solid} />,
    details: [
      [
        () => <path d="M8 46 L50 12 L92 46 Z" fill={RED} {...solid} />,
        () => <path d="M12 46 V26 H26 V34 H42 V26 H58 V34 H74 V26 H88 V46 Z" fill={LIGHT} {...solid} />,
        () => <path d="M12 46 Q14 14 50 14 Q86 14 88 46 Z" fill={GOLD} {...solid} />,
      ],
      [
        () => <><rect x="66" y="6" width="13" height="34" fill={INK} /><circle cx="86" cy="7" r="5" fill="none" stroke={INK} strokeWidth={3} /></>,
        () => <><path d="M50 30 V3" {...line} /><path d="M50 2 H76 L68 9 L76 16 H50 Z" fill={LIGHT} {...solid} /></>,
        () => <path d="M22 40 V4 M10 6 H34 M14 15 H30" {...line} />,
      ],
      [
        () => <circle cx="66" cy="61" r="10" fill={LIGHT} {...solid} />,
        () => <><rect x="55" y="51" width="22" height="20" fill={LIGHT} {...solid} /><path d="M66 51 V71 M55 61 H77" {...line} strokeWidth={3} /></>,
        () => <path d="M54 72 V60 Q66 40 78 60 V72 Z" fill={INK} />,
      ],
      [
        () => <><rect x="26" y="60" width="20" height="34" fill={INK} /><circle cx="41" cy="78" r="2.5" fill={GOLD} /></>,
        () => <path d="M26 94 V70 Q36 50 46 70 V94 Z" fill={LIGHT} {...solid} />,
        () => <><rect x="24" y="62" width="24" height="32" fill={GOLD} {...solid} /><path d="M24 62 L48 94 M48 62 L24 94" {...line} strokeWidth={3} /></>,
      ],
      [
        () => <><path d={FENCE} {...line} strokeWidth={8} /><path d={FENCE} {...line} stroke={LIGHT} /></>,
        () => <><circle cx="60" cy="86" r="6" fill={RED} {...solid} /><circle cx="74" cy="86" r="6" fill={RED} {...solid} /></>,
        () => <path d="M50 94 Q52 78 60 84 Q66 74 72 84 Q80 78 82 94 Z" fill="#2f7a45" {...solid} />,
      ],
    ],
  },
};

function parse(face: string) {
  const [figure, color, details] = face.split(":");
  const drawing = FIGURES[figure as MemoriaFigure];
  if (!drawing || !details) return null;
  return { drawing, color: MEMORIA_COLORS[Number(color)] ?? MEMORIA_COLORS[0], details: Array.from(details, Number) };
}

const emojiBoxes = new Map<string, string>();

/** Área que o emoji ocupa de verdade. Muda com a fonte de cada aparelho, por isso é medida. */
function emojiBox(emoji: string): string {
  const known = emojiBoxes.get(emoji);
  if (known) return known;
  const context = document.createElement("canvas").getContext("2d");
  if (context) context.font = "100px " + EMOJI_FONT;
  const size = context?.measureText(emoji);
  const width = size ? size.actualBoundingBoxLeft + size.actualBoundingBoxRight : 0;
  const height = size ? size.actualBoundingBoxAscent + size.actualBoundingBoxDescent : 0;
  // Sem medida, uma área com folga para a figura não sair cortada.
  const box =
    size && width > 0 && height > 0
      ? [-size.actualBoundingBoxLeft, -size.actualBoundingBoxAscent, width, height].join(" ")
      : "0 -100 137 137";
  emojiBoxes.set(emoji, box);
  return box;
}

/** Texto para leitor de tela. */
export function faceLabel(face: string): string {
  const parsed = parse(face);
  return parsed ? parsed.drawing.name + ", detalhes " + parsed.details.map((value) => value + 1).join(" ") : face;
}

/** A figura ocupa quase toda a carta, seja emoji ou desenho. */
export function CardFace({ face }: { face: string }) {
  const parsed = parse(face);
  if (!parsed) {
    return (
      <svg viewBox={emojiBox(face)} className="size-[94%] select-none overflow-visible" aria-hidden="true">
        <text fontSize={100} fontFamily={EMOJI_FONT}>
          {face}
        </text>
      </svg>
    );
  }
  const { drawing, color, details } = parsed;
  const layer = (behind: boolean) =>
    drawing.details.map((variants, index) =>
      drawing.behind.includes(index) === behind ? <g key={index}>{variants[details[index]]?.(color)}</g> : null
    );
  return (
    <svg viewBox="0 0 100 100" className="size-[94%]" aria-hidden="true">
      {layer(true)}
      {drawing.body(color)}
      {layer(false)}
    </svg>
  );
}

export default CardFace;
