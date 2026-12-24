// apps/web/src/features/games/registry.tsx
import type { ComponentType } from "react";
import { ForcaBoard } from "./forca/ForcaBoard";
import { StopBoard } from "./stop/StopBoard";
import { MemoriaBoard } from "./memoria/MemoriaBoard";

export interface GameBoardProps {
  state: any;
  me: string | null;
  send: (action: Record<string, unknown>) => Promise<unknown>;
  players?: { userId: string; displayName: string }[];
}

export const GAME_BOARDS: Record<string, ComponentType<GameBoardProps>> = {
  forca: ForcaBoard,
  stop: StopBoard,
  memoria: MemoriaBoard,
};

export function getBoard(gameSlug: string): ComponentType<GameBoardProps> | null {
  return GAME_BOARDS[gameSlug] ?? null;
}

export default GAME_BOARDS;