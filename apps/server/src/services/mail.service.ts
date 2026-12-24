import nodemailer, { type Transporter } from "nodemailer";
import { config } from "../config";

let transporter: Transporter | null = null;

function getTransporter(): Transporter {
  if (!transporter) {
    transporter = nodemailer.createTransport({
      host: config.SMTP_HOST,
      port: config.SMTP_PORT,
      secure: config.SMTP_PORT === 465,
      requireTLS: config.isProd && config.SMTP_PORT !== 465,
      auth: config.SMTP_USER ? { user: config.SMTP_USER, pass: config.SMTP_PASS } : undefined,
      connectionTimeout: 10_000,
    });
  }
  return transporter;
}

export function mailEnabled(): boolean {
  return Boolean(config.SMTP_HOST && config.MAIL_FROM);
}

export async function sendPasswordReset(to: string, name: string, url: string, minutes: number): Promise<void> {
  await getTransporter().sendMail({
    from: config.MAIL_FROM,
    to,
    subject: "Redefinir a senha — Jogos entre amigos",
    text:
      `Olá, ${name}!\n\n` +
      `Para criar uma nova senha, abra o link abaixo. Ele vale por ${minutes} minutos e só funciona uma vez.\n\n` +
      `${url}\n\n` +
      "Se você não pediu isso, ignore esta mensagem: sua senha continua a mesma.\n",
  });
}
