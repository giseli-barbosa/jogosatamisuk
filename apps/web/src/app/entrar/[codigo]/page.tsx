import type { Metadata } from "next";
import Link from "next/link";
import { headers } from "next/headers";
import { redirect } from "next/navigation";
import { GAME_META, type GameSlug } from "@jogos/shared";
import { AuthShell, Notice } from "@/components/ui/Form";
import { codeText } from "@/lib/messages";
import { withNext } from "@/lib/next";
import { getSessionUser } from "@/lib/session";

const BACKEND = process.env.INTERNAL_API_URL ?? "http://127.0.0.1:3006";

export const metadata: Metadata = { title: "Convite para jogar" };

interface RoomPreview {
  gameSlug: GameSlug;
  phase: string;
  hostName: string | null;
  players: number;
  seatsMax: number;
}

async function loadRoom(code: string): Promise<RoomPreview | null> {
  try {
    const forwarded = (await headers()).get("x-forwarded-for") ?? "";
    const res = await fetch(`${BACKEND}/api/rooms/${encodeURIComponent(code)}`, {
      headers: { accept: "application/json", "x-forwarded-for": forwarded },
      cache: "no-store",
      signal: AbortSignal.timeout(5000),
    });
    return res.ok ? (await res.json()).data.room : null;
  } catch {
    return null;
  }
}

/** Destino do link de convite: com conta vai direto; sem conta, entra ou se cadastra e volta. */
export default async function EntrarPage({ params, searchParams }: {
  params: Promise<{ codigo: string }>;
  searchParams: Promise<{ assistir?: string }>;
}) {
  const code = (await params).codigo.toUpperCase().replace(/[^A-Z0-9]/g, "").slice(0, 6);
  const watching = (await searchParams).assistir === "1";
  const suffix = code + (watching ? "?assistir=1" : "");
  if (await getSessionUser()) redirect("/sala/" + suffix);

  const room = await loadRoom(code);
  if (!room) {
    return (
      <AuthShell eyebrow="Convite para jogar" title="Sala não encontrada">
        <Notice error>{codeText("ROOM_NOT_FOUND")}</Notice>
        <Link href="/" className="btn-felt w-full">
          Ir para o início
        </Link>
      </AuthShell>
    );
  }

  const next = "/entrar/" + suffix;
  return (
    <AuthShell
      eyebrow="Convite para jogar"
      title={GAME_META[room.gameSlug].name}
      hint={
        <>
          {room.hostName ? `${room.hostName} chamou você ` : "Chamaram você "}
          {watching ? "para assistir" : "para a mesa"}. Sala <b>{code}</b>, {room.players} de {room.seatsMax} lugares
          ocupados{room.phase === "LOBBY" ? "." : ", partida em andamento."}
        </>
      }
    >
      <div className="grid gap-2">
        <Link href={withNext("/cadastro", next)} className="btn-felt w-full">
          Criar conta e entrar
        </Link>
        <Link
          href={withNext("/login", next)}
          className="rounded-xl border border-felt-700/40 px-4 py-2.5 text-center text-sm font-semibold text-felt-700 transition hover:bg-ivory-100"
        >
          Já tenho conta ou PIN
        </Link>
      </div>
    </AuthShell>
  );
}
