// apps/server/src/realtime/handlers/reaction.handlers.ts
import type { Server, Socket } from "socket.io";
import { C2S, S2C, reactionSchema, type PublicUser, type ReactionNewPayload } from "@jogos/shared";
import { rooms } from "../rooms/RoomManager";
import { allow } from "../rateLimit";

const ok = <T>(data: T) => ({ ok: true as const, data });
const fail = (code: string, message = "") => ({ ok: false as const, error: { code, message } });

let reactionSeq = 0;

export function registerReactionHandlers(io: Server, socket: Socket): void {
  const user = socket.data.user as PublicUser;

  socket.on(C2S.REACTION_SEND, (payload: unknown, ack?: (response: unknown) => void) => {
    const parsed = reactionSchema.safeParse(payload);
    if (!parsed.success) return ack?.(fail("INVALID_BODY"));
    if (!allow(socket.id, "reaction", 5, 1.25)) return ack?.(fail("RATE_LIMITED"));

    const room = rooms.roomOf(user.id);
    if (!room) return ack?.(fail("ROOM_NOT_FOUND"));
    if (!room.hasParticipant(user.id)) return ack?.(fail("NOT_SEATED"));

    const ts = Date.now();
    reactionSeq += 1;
    const event: ReactionNewPayload = {
      id: socket.id + "-" + String(ts) + "-" + String(reactionSeq),
      userId: user.id,
      displayName: user.displayName,
      reactionId: parsed.data.reactionId,
      ts,
    };
    io.to(room.ioRoom).emit(S2C.REACTION_NEW, event);
    ack?.(ok({ delivered: true, id: event.id }));
  });
}