// apps/server/src/config.ts
import dotenv from "dotenv";
import { z } from "zod";

dotenv.config({ path: "../../.env" });
dotenv.config();

// No .env, "VAR=" significa "não configurado".
const optionalText = z
  .string()
  .trim()
  .optional()
  .transform((value) => value || undefined);

const envSchema = z.object({
  NODE_ENV: z.enum(["development", "test", "production"]).default("development"),
  PORT: z.coerce.number().int().min(1).max(65535).default(3006),
  DATABASE_URL: z.string().min(1).default("file:./dev.db"),
  PUBLIC_ORIGIN: z.string().url().default("http://localhost:3005"),
  SESSION_SECRET: z.string().min(16, "SESSION_SECRET precisa de pelo menos 16 caracteres"),
  ADMIN_NAME: z.string().min(2).max(24).default("Admin"),
  ADMIN_PIN: z.string().min(4, "ADMIN_PIN precisa de pelo menos 4 caracteres").max(12),
  TOKEN_TTL_DAYS: z.coerce.number().int().min(1).max(365).default(30),
  PASSWORD_RESET_MINUTES: z.coerce.number().int().min(5).max(1440).default(60),
  SMTP_HOST: optionalText,
  SMTP_PORT: z.preprocess((value) => value || undefined, z.coerce.number().int().min(1).max(65535).default(587)),
  SMTP_USER: optionalText,
  SMTP_PASS: optionalText,
  MAIL_FROM: optionalText,
  MAX_ROOMS: z.coerce.number().int().min(1).max(500).default(50),
  SEAT_TTL_SECONDS: z.coerce.number().int().min(5).max(300).default(30),
  ROOM_EMPTY_TTL_SECONDS: z.coerce.number().int().min(30).max(3600).default(300),
});

const parsed = envSchema.safeParse(process.env);

if (!parsed.success) {
  const details = parsed.error.issues
    .map((issue) => issue.path.join(".") + ": " + issue.message)
    .join(" | ");
  throw new Error("[jogos] Configuração inválida. Verifique o arquivo .env. " + details);
}

const env = parsed.data;

export const config = Object.freeze({
  NODE_ENV: env.NODE_ENV,
  PORT: env.PORT,
  DATABASE_URL: env.DATABASE_URL,
  PUBLIC_ORIGIN: env.PUBLIC_ORIGIN.replace(/\/+$/, ""),
  SESSION_SECRET: env.SESSION_SECRET,
  ADMIN_NAME: env.ADMIN_NAME,
  ADMIN_PIN: env.ADMIN_PIN,
  TOKEN_TTL_DAYS: env.TOKEN_TTL_DAYS,
  PASSWORD_RESET_MINUTES: env.PASSWORD_RESET_MINUTES,
  SMTP_HOST: env.SMTP_HOST,
  SMTP_PORT: env.SMTP_PORT,
  SMTP_USER: env.SMTP_USER,
  SMTP_PASS: env.SMTP_PASS,
  MAIL_FROM: env.MAIL_FROM,
  MAX_ROOMS: env.MAX_ROOMS,
  SEAT_TTL_SECONDS: env.SEAT_TTL_SECONDS,
  ROOM_EMPTY_TTL_SECONDS: env.ROOM_EMPTY_TTL_SECONDS,
  isProd: env.NODE_ENV === "production",
  isDev: env.NODE_ENV === "development",
  isTest: env.NODE_ENV === "test",
});

export type AppConfig = typeof config;

export default config;