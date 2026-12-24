// Limites de envio. A vaga é reservada antes de falar com o Resend e devolvida se ele recusar.
import { prisma } from "../db/client";
import { config } from "../config";

const MAILS_PER_ACCOUNT_HOUR = 3;
const HOUR_MS = 3_600_000;

export type MailKind = "verify" | "reset" | "notice";

export interface MailSlot {
  kind: MailKind;
  userId: string;
  /** true: a conta já existia e entrou; pode usar a parte do dia reservada a ela. */
  priority: boolean;
}

// Uma reserva por vez, para pedidos simultâneos não furarem o limite.
let queue: Promise<unknown> = Promise.resolve();

function inTurn<T>(task: () => Promise<T>): Promise<T> {
  const result = queue.then(task);
  queue = result.catch(() => undefined);
  return result;
}

export async function accountMailLimitReached(userId: string, kind: MailKind): Promise<boolean> {
  const recent = await prisma.emailSend.count({
    where: { userId, kind, createdAt: { gt: new Date(Date.now() - HOUR_MS) } },
  });
  return recent >= MAILS_PER_ACCOUNT_HOUR;
}

async function reserve({ kind, userId, priority }: MailSlot): Promise<string | null> {
  const dayAgo = new Date(Date.now() - 24 * HOUR_MS);
  await prisma.emailSend.deleteMany({ where: { createdAt: { lt: dayAgo } } });
  // Cadastro e confirmação qualquer um dispara: usam no máximo 2/3 do dia, e o resto fica para senha.
  const cap = priority ? config.MAIL_DAILY_LIMIT : Math.floor((config.MAIL_DAILY_LIMIT * 2) / 3);
  if ((await prisma.emailSend.count()) >= cap) {
    console.warn("[jogos] teto diário de e-mails atingido");
    return null;
  }
  if (kind !== "notice" && (await accountMailLimitReached(userId, kind))) return null;
  return (await prisma.emailSend.create({ data: { kind, userId } })).id;
}

/** Envia se houver vaga. Devolve false no limite; se o envio falhar, libera a vaga e repassa o erro. */
export async function withMailSlot(slot: MailSlot, send: () => Promise<unknown>): Promise<boolean> {
  const id = await inTurn(() => reserve(slot));
  if (!id) return false;
  try {
    await send();
    return true;
  } catch (error) {
    await prisma.emailSend.deleteMany({ where: { id } });
    throw error;
  }
}
