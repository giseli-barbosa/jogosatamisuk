// apps/server/src/db/client.ts
import { PrismaClient } from "@prisma/client";
import { config } from "../config";

function addParam(url: string, key: string, value: string): string {
  if (url.includes(`${key}=`)) return url;
  const sep = url.includes("?") ? "&" : "?";
  return `${url}${sep}${key}=${value}`;
}

function buildDatasourceUrl(): string {
  let url = config.DATABASE_URL;
  url = addParam(url, "connection_limit", "1");
  url = addParam(url, "socket_timeout", "10");
  return url;
}

const globalForPrisma = globalThis as unknown as { __jogosPrisma?: PrismaClient };

export const prisma: PrismaClient =
  globalForPrisma.__jogosPrisma ??
  new PrismaClient({
    datasourceUrl: buildDatasourceUrl(),
    log: config.isProd ? ["error"] : ["warn", "error"],
  });

if (!config.isProd) {
  globalForPrisma.__jogosPrisma = prisma;
}

let initialized = false;

export async function initDb(): Promise<void> {
  if (initialized) return;
  await prisma.$connect();
  await prisma.$queryRawUnsafe("PRAGMA journal_mode = WAL;");
  await prisma.$executeRawUnsafe("PRAGMA busy_timeout = 5000;");
  await prisma.$executeRawUnsafe("PRAGMA foreign_keys = ON;");
  await prisma.$executeRawUnsafe("PRAGMA synchronous = NORMAL;");
  initialized = true;
}

export async function disconnectDb(): Promise<void> {
  await prisma.$disconnect();
  initialized = false;
}