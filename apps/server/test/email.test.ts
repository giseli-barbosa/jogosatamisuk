import { after, before, test } from "node:test";
import assert from "node:assert/strict";
import net, { type AddressInfo } from "node:net";
import { startServer } from "./helpers";

// Servidor SMTP mínimo: aceita tudo e guarda a mensagem recebida.
let message = "";
const smtp = net.createServer((socket) => {
  let inData = false;
  socket.on("error", () => undefined);
  socket.write("220 teste\r\n");
  socket.on("data", (chunk) => {
    const text = chunk.toString();
    if (inData) {
      message += text;
      if (message.endsWith("\r\n.\r\n")) {
        inData = false;
        socket.write("250 ok\r\n");
      }
    } else if (text.startsWith("DATA")) {
      inData = true;
      socket.write("354 envie\r\n");
    } else {
      socket.write(text.startsWith("QUIT") ? "221 tchau\r\n" : "250 ok\r\n");
    }
  });
});

let app: Awaited<ReturnType<typeof startServer>>;
before(async () => {
  await new Promise<void>((resolve) => smtp.listen(0, "127.0.0.1", resolve));
  const port = String((smtp.address() as AddressInfo).port);
  app = await startServer({ SMTP_HOST: "127.0.0.1", SMTP_PORT: port, MAIL_FROM: "jogos@example.com" });
});
after(async () => {
  await app.stop();
  smtp.close();
});

/** Corpo e assunto sem as codificações de e-mail, para procurar textos e links. */
async function received(to: string): Promise<string> {
  for (let i = 0; i < 300; i += 1) {
    const mail = message.split("\r\n.\r\n").slice(0, -1).find((text) => text.includes("To: " + to));
    if (mail) {
      message = "";
      const bytes = mail.replace(/=\r\n/g, "").replace(/=([0-9A-F]{2})/g, (_, hex) => String.fromCharCode(parseInt(hex, 16)));
      return Buffer.from(bytes, "latin1").toString("utf8");
    }
    await new Promise((resolve) => setTimeout(resolve, 10));
  }
  throw new Error("nenhum e-mail para " + to);
}

test("com SMTP, o cadastro envia a confirmação e, depois de confirmar, as boas-vindas", async () => {
  const email = "joana@example.com";
  const reply = await app.post("/auth/register", { displayName: "Joana <b>", email, password: "girassol-9" });
  assert.deepEqual([reply.body.data.confirmEmail, reply.body.data.emailSent], [true, true]);
  const mail = await received(email);
  assert.match(mail, /From: jogos@example\.com/);
  assert.match(mail, /Joana &lt;b&gt;/, "o nome é escapado no HTML");
  const token = /\/confirmar-email#([\w-]{43})/.exec(mail)![1];
  assert.equal((await app.post("/auth/confirm-email", { token })).body.data.signedIn, true);
  assert.match(await received(email), /Sua conta está pronta/);
});

test("com SMTP, a recuperação envia o link e a troca de senha é avisada", async () => {
  const { email } = await app.account("Karen");
  await received(email);
  assert.equal((await app.post("/auth/forgot", { email })).body.data.emailEnabled, true);
  const token = /\/redefinir-senha#([\w-]{43})/.exec(await received(email))![1];
  assert.equal((await app.post("/auth/reset", { token, password: "outra-senha-1" })).status, 200);
  assert.match(await received(email), /A senha da sua conta foi alterada/);
});

test("se o servidor de e-mail cair, a conta é criada e a resposta diz que o envio falhou", async (t) => {
  t.mock.method(console, "error", () => undefined);
  await new Promise<void>((resolve) => smtp.close(() => resolve()));
  const reply = await app.post("/auth/register", { displayName: "Leo", email: "leo@example.com", password: "girassol-9" });
  assert.deepEqual([reply.status, reply.body.data.confirmEmail, reply.body.data.emailSent], [200, true, false]);
});
