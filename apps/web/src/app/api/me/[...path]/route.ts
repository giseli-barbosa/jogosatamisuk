// apps/web/src/app/api/me/[...path]/route.ts
import { makeProxy } from "@/lib/proxy";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const proxy = makeProxy("me");

export { proxy as GET, proxy as POST };
