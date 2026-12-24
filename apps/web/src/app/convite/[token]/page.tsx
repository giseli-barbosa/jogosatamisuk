// apps/web/src/app/convite/[token]/page.tsx
"use client";

import { useRouter } from "next/navigation";
import { use, useEffect, useState } from "react";
import { getMe } from "@/lib/api";
import RegisterForm from "@/components/auth/RegisterForm";
import { AuthShell } from "@/components/ui/Form";

const AVATARS = ["pawn-01", "pawn-02", "pawn-03", "pawn-04", "pawn-05", "pawn-06"];

export default function ConvitePage({ params }: { params: Promise<{ token: string }> }) {
  const { token } = use(params);
  const router = useRouter();
  const [avatarId, setAvatarId] = useState(AVATARS[0]);

  useEffect(() => {
    let alive = true;
    getMe()
      .then((user) => {
        if (alive && user) router.replace("/salao");
      })
      .catch(() => undefined);
    return () => {
      alive = false;
    };
  }, [router]);

  return (
    <AuthShell eyebrow="Convite recebido" title="Criar conta" hint="Você foi convidado para os Jogos entre amigos.">
      <RegisterForm next="/salao" invite={{ token, avatarId }}>
        <div className="space-y-1">
          <span className="block text-xs font-semibold text-felt-500">Avatar</span>
          <div className="grid grid-cols-6 gap-2" role="radiogroup" aria-label="Escolha de avatar">
            {AVATARS.map((avatar) => {
              const active = avatar === avatarId;
              return (
                <button
                  key={avatar}
                  type="button"
                  role="radio"
                  aria-checked={active}
                  onClick={() => setAvatarId(avatar)}
                  className={
                    "grid aspect-square place-items-center rounded-xl border-2 font-display text-sm font-bold transition focus-visible:outline focus-visible:outline-2 focus-visible:outline-brass-500 " +
                    (active
                      ? "border-brass-500 bg-ivory-100 text-felt-700"
                      : "border-transparent bg-ivory-100/60 text-felt-500 hover:border-wood-700/40")
                  }
                >
                  {avatar.slice(-2)}
                </button>
              );
            })}
          </div>
        </div>
      </RegisterForm>
    </AuthShell>
  );
}
