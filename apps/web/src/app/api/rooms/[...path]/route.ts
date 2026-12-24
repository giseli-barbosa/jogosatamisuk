// apps/web/src/app/api/rooms/[...path]/route.ts
import { makeProxy } from "@/lib/proxy";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const proxy = makeProxy("rooms");

export { proxy as GET };
