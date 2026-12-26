import type { Metadata } from "next";
import Link from "next/link";
import { headers } from "next/headers";
import { redirect } from "next/navigation";
import RegisterForm from "@/components/auth/RegisterForm";
import { AuthShell, Notice } from "@/components/ui/Form";
import { codeText } from "@/lib/messages";
import { safeNext, withNext } from "@/lib/next";
import { getSessionUser } from "@/lib/session";

const BACKEND = process.env.INTERNAL_API_URL ?? "http://127.0.0.1:3006";

export const metadata: Metadata = { title: "Criar conta" };

/** Só escolhe a tela: quem decide é o servidor, ao criar a conta. Na dúvida, mostra o formulário. */
async function signupClosed(next: string): Promise<boolean> {
  try {
    const forwarded = (await headers()).get("x-forwarded-for") ?? "";
    const res = await fetch(`${BACKEND}/api/auth/signup?next=${encodeURIComponent(next)}`, {
      headers: { accept: "application/json", "x-forwarded-for": forwarded },
      cache: "no-store",
      signal: AbortSignal.timeout(5000),
    });
    return res.ok && (await res.json()).data.open === false;
  } catch {
    return false;
  }
}

export default async function CadastroPage({ searchParams }: { searchParams: Promise<{ next?: string }> }) {
  const next = safeNext((await searchParams).next);
  if (await getSessionUser()) redirect(next);
  if (await signupClosed(next)) {
    return (
      <AuthShell title="Cadastro só com convite">
        <Notice>{codeText("SIGNUP_CLOSED")}</Notice>
        <p className="text-sm text-felt-500">
          Peça a quem joga aqui um convite ou o link da sala e abra-o neste aparelho.
        </p>
        <Link href={withNext("/login", next)} className="btn-felt w-full">
          Já tenho conta ou PIN
        </Link>
      </AuthShell>
    );
  }
  return (
    <AuthShell
      title="Criar conta"
      hint="Já joga com nome e PIN? Entre com eles e complete a conta no Perfil, para manter o seu histórico."
    >
      <RegisterForm next={next} />
    </AuthShell>
  );
}
