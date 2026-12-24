import { after, before, test } from "node:test";
import assert from "node:assert/strict";
import net, { type AddressInfo } from "node:net";
import { startServer } from "./helpers";

// Servidor SMTP mínimo: aceita tudo e guarda a mensagem recebida.
let message = "";
const smtp = net.createServer((socket) => {
  let inData = false;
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

test("com SMTP configurado, a recuperação envia o link por e-mail", async () => {
  const { email } = await app.account("Joana");
  const reply = await app.post("/auth/forgot", { email });
  assert.equal(reply.body.data.emailEnabled, true);
  while (!message.endsWith("\r\n.\r\n")) await new Promise((resolve) => setTimeout(resolve, 10));
  assert.match(message, /To: joana@example\.com/);
  // Desfaz as quebras do quoted-printable antes de procurar o link.
  assert.match(message.replace(/=\r\n/g, ""), /\/redefinir-senha#[\w-]{43}/);
});
