// Proxy de mesma origem (BFF) usado pelas rotas de src/app/api.
import "server-only";
import { NextRequest, NextResponse } from "next/server";

const BACKEND = process.env.INTERNAL_API_URL ?? "http://127.0.0.1:3006";
const UPSTREAM_TIMEOUT_MS = 15000;

function expectedOrigin(req: NextRequest): string {
  return (process.env.PUBLIC_ORIGIN ?? req.nextUrl.origin).replace(/\/+$/, "");
}

function originMismatch(req: NextRequest): boolean {
  const origin = req.headers.get("origin");
  if (!origin) return false;
  return origin.replace(/\/+$/, "") !== expectedOrigin(req);
}

function jsonError(status: number, code: string, message?: string): NextResponse {
  const error = message ? { code, message } : { code };
  return NextResponse.json({ ok: false, error }, { status });
}

function readSetCookies(headers: Headers): string[] {
  const withGetter = headers as unknown as { getSetCookie?: () => string[] };
  if (typeof withGetter.getSetCookie === "function") {
    return withGetter.getSetCookie();
  }
  const single = headers.get("set-cookie");
  return single ? [single] : [];
}

async function proxy(
  prefix: string,
  req: NextRequest,
  ctx: { params: Promise<{ path?: string[] }> }
): Promise<NextResponse> {
  if (originMismatch(req)) {
    return jsonError(403, "BAD_ORIGIN");
  }

  // Rotas sem segmento dinâmico (ex.: /api/ranking) podem não trazer params.
  const path = (await ctx.params)?.path ?? [];
  for (let i = 0; i < path.length; i += 1) {
    const segment = path[i];
    if (!segment || segment === "." || segment === ".." || segment.includes("/")) {
      return jsonError(404, "NOT_FOUND");
    }
  }

  const method = req.method.toUpperCase();
  const hasBody = method !== "GET" && method !== "HEAD";
  const body = hasBody ? await req.text() : undefined;

  const headers: Record<string, string> = {
    accept: req.headers.get("accept") ?? "application/json",
    cookie: req.headers.get("cookie") ?? "",
    origin: req.headers.get("origin") ?? expectedOrigin(req),
    "user-agent": req.headers.get("user-agent") ?? "",
    "x-forwarded-for": req.headers.get("x-forwarded-for") ?? req.headers.get("cf-connecting-ip") ?? "",
    "x-forwarded-proto": req.nextUrl.protocol.replace(":", ""),
    "x-forwarded-host": req.nextUrl.host,
  };
  const contentType = req.headers.get("content-type");
  if (contentType) headers["content-type"] = contentType;

  const encodedPath = path.map((segment) => encodeURIComponent(segment)).join("/");
  const suffix = encodedPath ? "/" + encodedPath : "";
  const url = BACKEND + "/api/" + prefix + suffix + req.nextUrl.search;

  let upstream: Response;
  try {
    upstream = await fetch(url, {
      method,
      headers,
      body,
      redirect: "manual",
      cache: "no-store",
      signal: AbortSignal.timeout(UPSTREAM_TIMEOUT_MS),
    });
  } catch {
    return jsonError(502, "UPSTREAM_UNAVAILABLE", "Backend indisponível no momento.");
  }

  const response = new NextResponse(upstream.body, { status: upstream.status });
  const upstreamType = upstream.headers.get("content-type");
  if (upstreamType) response.headers.set("content-type", upstreamType);
  const cookies = readSetCookies(upstream.headers);
  for (let i = 0; i < cookies.length; i += 1) {
    response.headers.append("set-cookie", cookies[i]);
  }
  response.headers.set("cache-control", "no-store");
  return response;
}

export function makeProxy(prefix: string) {
  return (req: NextRequest, ctx: { params: Promise<{ path?: string[] }> }) => proxy(prefix, req, ctx);
}
