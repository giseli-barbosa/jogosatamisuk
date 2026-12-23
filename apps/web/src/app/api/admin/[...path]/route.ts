// apps/web/src/app/api/admin/[...path]/route.ts
import { makeProxy } from "@/lib/proxy";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const proxy = makeProxy("admin");

export { proxy as GET, proxy as POST, proxy as PUT, proxy as PATCH, proxy as DELETE };
