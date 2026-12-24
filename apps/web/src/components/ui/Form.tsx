import type { InputHTMLAttributes, ReactNode } from "react";

export function AuthShell({ eyebrow, title, hint, children }: {
  eyebrow?: string;
  title: string;
  hint?: ReactNode;
  children: ReactNode;
}) {
  return (
    <main className="table-felt grid min-h-dvh place-items-center p-6">
      <div className="card-wood w-full max-w-sm space-y-4 p-6">
        <div>
          <p className="text-xs font-semibold uppercase tracking-[0.25em] text-brass-500">
            {eyebrow ?? "Jogos entre amigos"}
          </p>
          <h1 className="mt-1 font-display text-2xl font-bold text-felt-700">{title}</h1>
          {hint && <div className="mt-1 text-sm text-felt-500">{hint}</div>}
        </div>
        {children}
      </div>
    </main>
  );
}

export function Field({ id, label, hint, ...input }: {
  id: string;
  label: string;
  hint?: string;
} & InputHTMLAttributes<HTMLInputElement>) {
  return (
    <div className="space-y-1">
      <label htmlFor={id} className="block text-xs font-semibold text-felt-500">
        {label}
      </label>
      <input id={id} className="input-wood" aria-describedby={hint ? id + "-hint" : undefined} {...input} />
      {hint && (
        <p id={id + "-hint"} className="text-[11px] text-felt-500">
          {hint}
        </p>
      )}
    </div>
  );
}

export function Notice({ error, children }: { error?: boolean; children: ReactNode }) {
  if (!children) return null;
  return (
    <p
      role={error ? "alert" : "status"}
      className={"rounded-lg px-3 py-2 text-sm text-felt-700 " + (error ? "bg-brass-500/20" : "bg-felt-500/15")}
    >
      {children}
    </p>
  );
}
