// apps/web/src/app/(app)/layout.tsx
import Link from "next/link";
import { cookies, headers } from "next/headers";
import { redirect } from "next/navigation";
import type { ReactNode } from "react";
import { withNext } from "@/lib/next";
import { getSessionUser } from "@/lib/session";

const BACKEND = process.env.INTERNAL_API_URL ?? "http://127.0.0.1:3006";
const ORIGIN = process.env.PUBLIC_ORIGIN ?? "http://localhost:3005";
const SESSION_COOKIE = "jogos_session";

async function logoutAction(): Promise<void> {
  "use server";
  const jar = await cookies();
  const token = jar.get(SESSION_COOKIE)?.value;
  try {
    await fetch(`${BACKEND}/api/auth/logout`, {
      method: "POST",
      headers: {
        "content-type": "application/json",
        cookie: token ? `${SESSION_COOKIE}=${token}` : "",
        origin: ORIGIN,
      },
      body: "{}",
      cache: "no-store",
    });
  } catch {
    // best effort: a sessão local é encerrada de qualquer forma
  }
  jar.delete(SESSION_COOKIE);
  redirect("/login");
}

export default async function AppLayout({ children }: { children: ReactNode }) {
  const user = await getSessionUser();
  if (!user) {
    const path = (await headers()).get("x-next-path") ?? "/salao";
    const room = /^\/sala\/(.+)$/.exec(path);
    redirect(room ? "/entrar/" + room[1] : withNext("/login", path));
  }

  const initial = user.displayName.trim().charAt(0).toUpperCase() || "?";
  const isAdmin = user.role === "ADMIN";

  return (
    <div data-theme="feltro" className="table-felt min-h-dvh">
      <a
        href="#conteudo"
        className="sr-only focus:not-sr-only focus:absolute focus:left-4 focus:top-4 focus:z-[70] focus:rounded-lg focus:bg-ivory-50 focus:px-4 focus:py-2 focus:text-sm focus:font-semibold focus:text-felt-700"
      >
        Pular para o conteúdo
      </a>

      <header className="fixed inset-x-0 top-0 z-50 border-b border-brass-500/30 bg-felt-900/85 backdrop-blur-md">
        <div className="mx-auto flex h-16 w-full max-w-5xl items-center gap-3 px-4">
          <Link
            href="/salao"
            className="font-display text-lg font-bold text-ivory-50 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brass-300"
          >
            ♟ Jogos <span className="text-brass-300">Atamis</span>
          </Link>

          <nav aria-label="Navegação principal" className="ml-2 hidden items-center gap-1 sm:flex">
            <Link
              href="/salao"
              className="rounded-full px-3 py-1.5 text-sm font-semibold text-ivory-100/80 transition hover:bg-felt-700 hover:text-ivory-50 focus-visible:outline focus-visible:outline-2 focus-visible:outline-brass-300"
            >
              Salão
            </Link>
            <Link
              href="/ranking"
              className="rounded-full px-3 py-1.5 text-sm font-semibold text-ivory-100/80 transition hover:bg-felt-700 hover:text-ivory-50 focus-visible:outline focus-visible:outline-2 focus-visible:outline-brass-300"
            >
              Ranking
            </Link>
            <Link
              href="/perfil"
              className="rounded-full px-3 py-1.5 text-sm font-semibold text-ivory-100/80 transition hover:bg-felt-700 hover:text-ivory-50 focus-visible:outline focus-visible:outline-2 focus-visible:outline-brass-300"
            >
              Perfil
            </Link>
            {isAdmin && (
              <Link
                href="/admin"
                className="rounded-full px-3 py-1.5 text-sm font-semibold text-brass-300 transition hover:bg-felt-700 hover:text-brass-300 focus-visible:outline focus-visible:outline-2 focus-visible:outline-brass-300"
              >
                Admin
              </Link>
            )}
          </nav>

          <div className="ml-auto flex items-center gap-3">
            <div className="flex items-center gap-2">
              <span
                aria-hidden="true"
                className="grid size-9 place-items-center rounded-full border border-brass-500/50 bg-felt-700 font-display text-base font-bold text-ivory-50"
              >
                {initial}
              </span>
              <div className="hidden leading-tight sm:block">
                <p className="max-w-32 truncate text-sm font-semibold text-ivory-50">
                  {user.displayName}
                </p>
                <p className="text-[10px] uppercase tracking-wide text-ivory-100/60">
                  {isAdmin ? "anfitrião geral" : "jogador"}
                </p>
              </div>
            </div>

            <form action={logoutAction}>
              <button
                type="submit"
                className="rounded-full border border-brass-500/40 px-3 py-1.5 text-sm font-semibold text-ivory-100 transition hover:bg-felt-700 hover:text-ivory-50 focus-visible:outline focus-visible:outline-2 focus-visible:outline-brass-300"
              >
                Sair
              </button>
            </form>
          </div>
        </div>

        <nav
          aria-label="Navegação principal (móvel)"
          className="flex items-center gap-1 overflow-x-auto px-4 pb-2 sm:hidden"
        >
          <Link
            href="/salao"
            className="whitespace-nowrap rounded-full bg-felt-700/70 px-3 py-1 text-xs font-semibold text-ivory-100"
          >
            Salão
          </Link>
          <Link
            href="/ranking"
            className="whitespace-nowrap rounded-full bg-felt-700/70 px-3 py-1 text-xs font-semibold text-ivory-100"
          >
            Ranking
          </Link>
          <Link
            href="/perfil"
            className="whitespace-nowrap rounded-full bg-felt-700/70 px-3 py-1 text-xs font-semibold text-ivory-100"
          >
            Perfil
          </Link>
          {isAdmin && (
            <Link
              href="/admin"
              className="whitespace-nowrap rounded-full bg-felt-700/70 px-3 py-1 text-xs font-semibold text-brass-300"
            >
              Admin
            </Link>
          )}
        </nav>
      </header>

      <main id="conteudo" className="scroll-mt-28 pt-28 sm:pt-20">
        {children}
      </main>

      <footer className="mx-auto w-full max-w-5xl px-4 pb-8 pt-4 text-center text-[11px] text-ivory-100/50">
        Mesa privada · jogos.atamis.uk · regras e placar no servidor
      </footer>
    </div>
  );
}