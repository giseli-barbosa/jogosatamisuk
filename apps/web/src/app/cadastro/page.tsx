import type { Metadata } from "next";
import { redirect } from "next/navigation";
import RegisterForm from "@/components/auth/RegisterForm";
import { AuthShell } from "@/components/ui/Form";
import { safeNext } from "@/lib/next";
import { getSessionUser } from "@/lib/session";

export const metadata: Metadata = { title: "Criar conta" };

export default async function CadastroPage({ searchParams }: { searchParams: Promise<{ next?: string }> }) {
  const next = safeNext((await searchParams).next);
  if (await getSessionUser()) redirect(next);
  return (
    <AuthShell
      title="Criar conta"
      hint="Já joga com nome e PIN? Entre com eles e complete a conta no Perfil, para manter o seu histórico."
    >
      <RegisterForm next={next} />
    </AuthShell>
  );
}
