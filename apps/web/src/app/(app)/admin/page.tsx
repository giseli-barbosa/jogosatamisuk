// apps/web/src/app/(app)/admin/page.tsx
import { redirect } from "next/navigation";
import type { Metadata } from "next";
import { getSessionUser } from "@/lib/session";
import AdminClient from "./AdminClient";

export const metadata: Metadata = {
  title: "Administração",
};

export default async function AdminPage() {
  const user = await getSessionUser();
  if (!user) redirect("/login");
  if (user.role !== "ADMIN") redirect("/salao");
  return <AdminClient />;
}