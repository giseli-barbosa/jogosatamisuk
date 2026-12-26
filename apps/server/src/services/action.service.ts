// Registro do que os administradores fazem no painel.
import type { Prisma } from "@prisma/client";

export type AdminActionKind =
  | "INVITE_CREATED"
  | "INVITE_REVOKED"
  | "USER_ACTIVATED"
  | "USER_DEACTIVATED"
  | "USER_PROMOTED"
  | "USER_DEMOTED"
  | "USER_RELEASED"
  | "RESET_LINK_CREATED"
  | "ROOM_CLOSED"
  | "SIGNUP_CLOSED"
  | "SIGNUP_OPENED";

/** Rótulo e motivo são texto livre: e-mails e links colados neles não entram no registro. */
function redact(text: string | null | undefined): string | null {
  return text ? text.replace(/\S*(?:@|:\/\/|\.\w+\/|convite\/|redefinir-senha|confirmar-email)\S*/g, "[oculto]") : null;
}

export async function logAction(
  db: Prisma.TransactionClient,
  actor: { id: string; displayName: string },
  action: AdminActionKind,
  // "name" é o nome da conta ou o código da sala; "label", o texto livre do convite.
  target: { id?: string; name?: string; label?: string | null; detail?: string | null } = {}
): Promise<void> {
  await db.adminAction.create({
    data: {
      actorId: actor.id,
      actorName: actor.displayName,
      action,
      targetId: target.id,
      targetName: target.name?.replace(/\S*@\S*/g, "[oculto]") ?? redact(target.label),
      detail: redact(target.detail),
    },
  });
}
