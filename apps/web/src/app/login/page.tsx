import type { Metadata } from "next";
import { redirect } from "next/navigation";
import LoginForm from "@/components/auth/LoginForm";
import { AuthShell } from "@/components/ui/Form";
import { safeNext } from "@/lib/next";
import { getSessionUser } from "@/lib/session";

export const metadata: Metadata = { title: "Entrar" };

export default async function LoginPage({ searchParams }: { searchParams: Promise<{ next?: string }> }) {
  const next = safeNext((await searchParams).next);
  if (await getSessionUser()) redirect(next);
  return (
    <AuthShell title="Sentar à mesa" hint="Joga com nome e PIN? Eles continuam valendo.">
      <LoginForm next={next} />
    </AuthShell>
  );
}
