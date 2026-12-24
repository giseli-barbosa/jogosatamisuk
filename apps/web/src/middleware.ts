import { NextResponse, type NextRequest } from "next/server";

// Informa ao layout qual página foi pedida, para o login voltar a ela depois.
export function middleware(req: NextRequest) {
  const headers = new Headers(req.headers);
  headers.set("x-next-path", req.nextUrl.pathname + req.nextUrl.search);
  return NextResponse.next({ request: { headers } });
}

export const config = {
  matcher: ["/sala/:path*", "/salao", "/perfil", "/ranking", "/admin"],
};
