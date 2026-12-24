// Envio de e-mails pela API do Resend. Modelos e fluxo adaptados do Gamão dos Mestres (src/server/email.ts).
import { randomUUID } from "node:crypto";
import { setTimeout } from "node:timers/promises";
import { config } from "../config";

const RESEND_URL = "https://api.resend.com/emails";
// Duas tentativas cabem nos 15 s que a web espera, então o cadastro sempre responde.
const ATTEMPT_TIMEOUT_MS = 5_000;
const RETRY_DELAY_MS = 1_000;

interface Attempt {
  ok: boolean;
  retry: boolean;
  reason: string;
}

async function post(body: string, idempotencyKey: string): Promise<Attempt> {
  try {
    const res = await fetch(RESEND_URL, {
      method: "POST",
      headers: {
        authorization: "Bearer " + config.RESEND_API_KEY,
        "content-type": "application/json",
        "user-agent": "jogos-server",
        "idempotency-key": idempotencyKey,
      },
      body,
      signal: AbortSignal.timeout(ATTEMPT_TIMEOUT_MS),
    });
    if (res.ok) return { ok: true, retry: false, reason: "" };
    const error = (await res.json().catch(() => ({}))) as { name?: string; message?: string };
    return {
      ok: false,
      retry: res.status >= 500 || error.name === "rate_limit_exceeded",
      reason: [res.status, error.name, error.message].filter(Boolean).join(" "),
    };
  } catch (error) {
    return { ok: false, retry: true, reason: error instanceof Error ? error.message : String(error) };
  }
}

/** Tenta de novo uma vez em falha passageira. A chave de idempotência impede o envio em dobro. */
async function deliver(payload: object): Promise<void> {
  const body = JSON.stringify(payload);
  const key = randomUUID();
  let attempt = await post(body, key);
  if (attempt.retry) {
    await setTimeout(RETRY_DELAY_MS);
    attempt = await post(body, key);
  }
  if (!attempt.ok) throw new Error("Resend recusou o envio: " + attempt.reason);
}

export function mailEnabled(): boolean {
  return Boolean(config.RESEND_API_KEY);
}

function escapeHtml(text: string): string {
  return text
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#x27;");
}

interface Message {
  subject: string;
  title: string;
  paragraphs: string[];
  button: { label: string; url: string };
  footer?: string;
}

const LINK_FALLBACK = "Se o botão não funcionar, copie e cole este endereço no navegador:";

function html({ title, paragraphs, button, footer }: Message): string {
  const p = (text: string, style = "") =>
    `<p style="font-size:16px;line-height:1.6;margin:0 0 16px;color:#1f4d3a;text-align:center;${style}">${escapeHtml(text)}</p>`;
  const url = escapeHtml(button.url);
  return `<!DOCTYPE html>
<html lang="pt-BR">
<head>
  <meta charset="UTF-8">
  <meta name="viewport" content="width=device-width, initial-scale=1.0">
  <title>${escapeHtml(title)}</title>
</head>
<body style="margin:0;padding:0;background:#12291f;font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,sans-serif;">
  <div style="max-width:600px;margin:0 auto;padding:20px;">
    <div style="background:#fbf7ec;border-radius:16px;padding:32px;">
      <h1 style="font-size:24px;text-align:center;margin:0 0 16px;color:#1b3a2d;">${escapeHtml(title)}</h1>
      ${paragraphs.map((text) => p(text)).join("\n      ")}
      <div style="text-align:center;">
        <a href="${url}" style="display:inline-block;background:#1b3a2d;color:#ffffff;text-decoration:none;padding:14px 32px;border-radius:12px;font-weight:700;font-size:16px;margin:8px 0 24px;">${escapeHtml(button.label)}</a>
      </div>
      ${p(LINK_FALLBACK, "font-size:14px;")}
      <div style="background:#f2ead6;border-radius:8px;padding:12px;font-family:monospace;font-size:13px;text-align:center;word-break:break-all;">${url}</div>
      ${footer ? p(footer, "font-size:14px;margin:16px 0 0;") : ""}
    </div>
    <p style="font-size:12px;color:#a9bdb2;text-align:center;">Jogos entre amigos · ${escapeHtml(config.PUBLIC_ORIGIN)}</p>
  </div>
</body>
</html>`;
}

function plain({ paragraphs, button, footer }: Message): string {
  return [...paragraphs, button.label + ":\n" + button.url, footer].filter(Boolean).join("\n\n") + "\n";
}

async function send(to: string, message: Message): Promise<void> {
  await deliver({
    from: config.MAIL_FROM,
    to: [to],
    subject: message.subject + " — Jogos entre amigos",
    text: plain(message),
    html: html(message),
  });
}

export function sendPasswordReset(to: string, name: string, url: string, minutes: number): Promise<void> {
  return send(to, {
    subject: "Redefinir a senha",
    title: "Redefina sua senha",
    paragraphs: [
      `Olá, ${name}! Recebemos um pedido para criar uma nova senha.`,
      `O link vale por ${minutes} minutos e só funciona uma vez.`,
    ],
    button: { label: "Criar nova senha", url },
    footer: "Se você não pediu isso, ignore esta mensagem: sua senha continua a mesma.",
  });
}

export function sendEmailVerification(to: string, name: string, url: string, hours: number): Promise<void> {
  return send(to, {
    subject: "Confirme seu e-mail",
    title: "Confirme seu e-mail",
    paragraphs: [`Olá, ${name}! Falta só confirmar que este e-mail é seu.`, `O link vale por ${hours} horas. Para confirmar, a página pede a senha da conta.`],
    button: { label: "Confirmar e-mail", url },
    footer: "Se você não fez este pedido, ignore esta mensagem e não abra o link.",
  });
}

export function sendWelcome(to: string, name: string): Promise<void> {
  return send(to, {
    subject: "Boas-vindas",
    title: `Boas-vindas, ${name}!`,
    paragraphs: ["Sua conta está pronta. Crie uma sala, mande o link para os amigos e bom jogo!"],
    button: { label: "Começar a jogar", url: config.PUBLIC_ORIGIN + "/salao" },
  });
}

/** Vai para o dono do endereço quando alguém tenta usá-lo em outra conta. */
export function sendEmailAlreadyUsed(to: string): Promise<void> {
  return send(to, {
    subject: "Este e-mail já tem uma conta",
    title: "Você já tem uma conta",
    paragraphs: [
      "Alguém tentou usar este e-mail em um cadastro.",
      "Se foi você, entre com a sua senha. Se não lembra dela, crie uma nova.",
    ],
    button: { label: "Criar nova senha", url: config.PUBLIC_ORIGIN + "/esqueci-senha" },
    footer: "Se não foi você, ignore esta mensagem: nada mudou na sua conta.",
  });
}

export function sendPasswordChanged(to: string): Promise<void> {
  return send(to, {
    subject: "Sua senha foi alterada",
    title: "Senha alterada",
    paragraphs: ["A senha da sua conta foi alterada.", "Se não foi você, crie uma nova senha agora mesmo."],
    button: { label: "Criar nova senha", url: config.PUBLIC_ORIGIN + "/esqueci-senha" },
  });
}

/** Para avisos que não podem atrasar nem derrubar a ação principal. */
export function sendInBackground(sending: () => Promise<unknown>): void {
  if (!mailEnabled()) return;
  sending().catch((error) => console.error("[jogos] falha ao enviar e-mail:", error));
}
