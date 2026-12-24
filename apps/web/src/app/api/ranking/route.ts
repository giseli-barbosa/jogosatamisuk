// apps/web/src/app/api/ranking/route.ts
import { makeProxy } from "@/lib/proxy";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const proxy = makeProxy("ranking");

export { proxy as GET };
