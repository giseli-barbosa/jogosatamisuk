// apps/server/src/services/achievement.service.ts
import { prisma } from "../db/client";
import type { Room } from "../realtime/rooms/Room";
import type { StandingRow } from "./match.service";

export interface UnlockedAchievement {
  userId: string;
  slug: string;
  name: string;
}

interface RoundSummary {
  perfect?: boolean;
  solverId?: string | null;
  stopCheio?: string[];
  bestStreak?: Record<string, number>;
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null;
}

export async function evaluateAchievements(
  matchId: string,
  room: Room,
  standings: StandingRow[]
): Promise<UnlockedAchievement[]> {
  const unlocked: UnlockedAchievement[] = [];
  const granted = new Set<string>();

  async function grant(userId: string, slug: string): Promise<void> {
    const key = userId + ":" + slug;
    if (granted.has(key)) return;
    const achievement = await prisma.achievement.findUnique({ where: { slug } });
    if (!achievement) return;
    try {
      await prisma.userAchievement.create({
        data: { userId, achievementId: achievement.id, matchId },
      });
      granted.add(key);
      unlocked.push({ userId, slug, name: achievement.name });
    } catch (error) {
      const code = isRecord(error) && typeof error.code === "string" ? error.code : "";
      if (code !== "P2002") throw error;
    }
  }

  for (const winner of standings.filter((row) => row.isWinner)) {
    await grant(winner.userId, "primeira-vitoria");
    const recent = await prisma.matchPlayer.findMany({
      where: { userId: winner.userId, match: { status: "FINISHED" } },
      orderBy: { match: { endedAt: "desc" } },
      take: 3,
      select: { isWinner: true },
    });
    if (recent.length === 3 && recent.every((row) => row.isWinner)) {
      await grant(winner.userId, "tricampeao");
    }
  }

  const seatedIds = Array.from(room.seats.keys());
  if (seatedIds.length >= 6) {
    for (let i = 0; i < seatedIds.length; i += 1) {
      await grant(seatedIds[i], "reuniao-de-familia");
    }
  }

  const hostedCount = await prisma.match.count({
    where: { hostId: room.hostId, status: "FINISHED" },
  });
  if (hostedCount >= 10) await grant(room.hostId, "anfitriao");

  for (let i = 0; i < seatedIds.length; i += 1) {
    const userId = seatedIds[i];
    const played = await prisma.matchPlayer.count({
      where: { userId, match: { status: "FINISHED" } },
    });
    if (played >= 25) await grant(userId, "maratonista");
  }

  const rounds = await prisma.round.findMany({
    where: { matchId },
    select: { summaryJson: true },
  });

  for (let i = 0; i < rounds.length; i += 1) {
    let summary: RoundSummary = {};
    try {
      const parsed = JSON.parse(rounds[i].summaryJson || "{}");
      if (isRecord(parsed)) summary = parsed as RoundSummary;
    } catch {
      continue;
    }

    if (summary.perfect === true && typeof summary.solverId === "string" && summary.solverId.length > 0) {
      await grant(summary.solverId, "forca-perfeita");
    }

    if (Array.isArray(summary.stopCheio)) {
      for (let j = 0; j < summary.stopCheio.length; j += 1) {
        const userId = summary.stopCheio[j];
        if (typeof userId === "string" && userId.length > 0) await grant(userId, "stop-cheio");
      }
    }

    if (isRecord(summary.bestStreak)) {
      const streaks = summary.bestStreak as Record<string, unknown>;
      const userIds = Object.keys(streaks);
      for (let j = 0; j < userIds.length; j += 1) {
        const userId = userIds[j];
        const value = Number(streaks[userId]);
        if (Number.isFinite(value) && value >= 3) await grant(userId, "memoria-fotografica");
      }
    }
  }

  return unlocked;
}

export default evaluateAchievements;