import type { GameSlug } from "@jogos/shared";
import { prisma } from "../db/client";

export interface RankingRow {
  userId: string;
  name: string;
  avatarId: string;
  matches: number;
  wins: number;
  points: number;
  position: number;
}

export async function computeRanking(game?: GameSlug): Promise<RankingRow[]> {
  const where = { match: game ? { status: "FINISHED", gameSlug: game } : { status: "FINISHED" } };
  const [aggregate, wins] = await Promise.all([
    prisma.matchPlayer.groupBy({ by: ["userId"], where, _sum: { finalScore: true }, _count: { _all: true } }),
    prisma.matchPlayer.groupBy({ by: ["userId"], where: { ...where, isWinner: true }, _count: { _all: true } }),
  ]);
  const winMap = new Map(wins.map((row) => [row.userId, row._count._all]));
  const users = await prisma.user.findMany({
    where: { id: { in: aggregate.map((row) => row.userId) } },
    select: { id: true, displayName: true, avatarId: true },
  });
  const userMap = new Map(users.map((user) => [user.id, user]));

  return aggregate
    .map((row) => ({
      userId: row.userId,
      name: userMap.get(row.userId)?.displayName ?? "Jogador",
      avatarId: userMap.get(row.userId)?.avatarId ?? "pawn-01",
      matches: row._count._all,
      wins: winMap.get(row.userId) ?? 0,
      points: row._sum.finalScore ?? 0,
    }))
    .sort((a, b) => b.wins - a.wins || b.points - a.points)
    // Mesmas vitórias e mesmos pontos: mesma posição.
    .map((row, _index, rows) => ({
      ...row,
      position: rows.findIndex((other) => other.wins === row.wins && other.points === row.points) + 1,
    }));
}
