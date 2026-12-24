// apps/web/src/app/layout.tsx
import type { Metadata, Viewport } from "next";
import type { ReactNode } from "react";
import "./globals.css";

export const metadata: Metadata = {
  title: {
    default: "Jogos entre amigos",
    template: "%s · Jogos entre amigos",
  },
  description:
    "Mesa privada de jogos para amigos e família — Forca, Stop e Memória em tempo real.",
};

export const viewport: Viewport = {
  themeColor: "#0f241b",
  width: "device-width",
  initialScale: 1,
};

export default function RootLayout({ children }: { children: ReactNode }) {
  return (
    <html lang="pt-BR">
      <body className="min-h-dvh antialiased">{children}</body>
    </html>
  );
}