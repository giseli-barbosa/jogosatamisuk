// apps/web/src/lib/session.ts
import "server-only";

import { cookies } from "next/headers";
import type { PublicUser } from "@jogos/shared";

const BACKEND = process.env.INTERNAL_API_URL ?? "http://127.0.0.1:3006";
const SESSION_COOKIE = "jogos_session";

export async function getSessionUser(): Promise<PublicUser | null> {
  try {
    const jar = await cookies();
    const session = jar.get(SESSION_COOKIE);
    if (!session || !session.value) return null;

    const response = await fetch(`${BACKEND}/api/auth/me`, {
      method: "GET",
      headers: {
        cookie: `${SESSION_COOKIE}=${session.value}`,
        accept: "application/json",
      },
      cache: "no-store",
      signal: AbortSignal.timeout(5000),
    });

    if (!response.ok) return null;

    const body = (await response.json()) as {
      ok: boolean;
      data?: { user: PublicUser };
    };
    if (!body.ok || !body.data) return null;
    return body.data.user;
  } catch {
    return null;
  }
}

export default getSessionUser;