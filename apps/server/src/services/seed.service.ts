// apps/server/src/services/seed.service.ts
import { prisma } from "../db/client";
import { config } from "../config";
import { hashPin } from "./auth.service";

interface AchievementSeed {
  slug: string;
  name: string;
  description: string;
  icon: string;
  tier: "BRONZE" | "SILVER" | "GOLD";
  criteria: Record<string, unknown>;
}

export const ACHIEVEMENT_SEEDS: AchievementSeed[] = [
  {
    slug: "primeira-vitoria",
    name: "Primeira Vitória",
    description: "Vença a sua primeira partida em qualquer jogo.",
    icon: "trophy",
    tier: "BRONZE",
    criteria: { wins: 1 },
  },
  {
    slug: "tricampeao",
    name: "Tricampeão",
    description: "Vença três partidas consecutivas.",
    icon: "crown",
    tier: "SILVER",
    criteria: { winStreak: 3 },
  },
  {
    slug: "forca-perfeita",
    name: "Forca Perfeita",
    description: "Complete uma palavra na Forca sem cometer nenhum erro.",
    icon: "target",
    tier: "SILVER",
    criteria: { forcaPerfectRound: true },
  },
  {
    slug: "stop-cheio",
    name: "Stop Cheio",
    description: "Atinja a pontuação máxima possível numa rodada de Stop.",
    icon: "bolt",
    tier: "GOLD",
    criteria: { stopMaxRound: true },
  },
  {
    slug: "memoria-fotografica",
    name: "Memória Fotográfica",
    description: "Encontre três pares consecutivos no seu turno da Memória.",
    icon: "brain",
    tier: "SILVER",
    criteria: { memoriaStreak: 3 },
  },
  {
    slug: "anfitriao",
    name: "Anfitrião",
    description: "Hospede dez partidas finalizadas.",
    icon: "home",
    tier: "BRONZE",
    criteria: { hosted: 10 },
  },
  {
    slug: "reuniao-de-familia",
    name: "Reunião de Família",
    description: "Jogue uma partida com seis ou mais jogadores à mesa.",
    icon: "users",
    tier: "SILVER",
    criteria: { players: 6 },
  },
  {
    slug: "maratonista",
    name: "Maratonista",
    description: "Complete vinte e cinco partidas.",
    icon: "medal",
    tier: "GOLD",
    criteria: { matches: 25 },
  },
];

export interface SeedResult {
  achievements: number;
  adminCreated: boolean;
}

export async function ensureSeed(): Promise<SeedResult> {
  let achievements = 0;
  for (let i = 0; i < ACHIEVEMENT_SEEDS.length; i += 1) {
    const seed = ACHIEVEMENT_SEEDS[i];
    const data = {
      slug: seed.slug,
      name: seed.name,
      description: seed.description,
      icon: seed.icon,
      tier: seed.tier,
      criteriaJson: JSON.stringify(seed.criteria),
    };
    await prisma.achievement.upsert({
      where: { slug: seed.slug },
      update: {
        name: data.name,
        description: data.description,
        icon: data.icon,
        tier: data.tier,
        criteriaJson: data.criteriaJson,
      },
      create: data,
    });
    achievements += 1;
  }

  let adminCreated = false;
  const userCount = await prisma.user.count();
  if (userCount === 0) {
    await prisma.user.create({
      data: {
        displayName: config.ADMIN_NAME,
        avatarId: "pawn-01",
        role: "ADMIN",
        pinHash: hashPin(config.ADMIN_PIN),
      },
    });
    adminCreated = true;
    console.log("[jogos] administrador criado: " + config.ADMIN_NAME);
  }

  return { achievements, adminCreated };
}

export default ensureSeed;