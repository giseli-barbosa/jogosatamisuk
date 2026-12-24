// apps/web/src/app/api/auth/[...path]/route.ts
import { makeProxy } from "@/lib/proxy";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const proxy = makeProxy("auth");

export { proxy as GET, proxy as POST, proxy as PUT, proxy as PATCH, proxy as DELETE };
