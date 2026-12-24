# E-mails do site

O servidor envia por SMTP quatro mensagens: confirmação de e-mail, link de nova senha,
boas-vindas e aviso de senha alterada. O módulo foi adaptado do Gamão dos Mestres.

## Ativar com o Cloudflare Email Service

O domínio `atamis.uk` já usa o DNS da Cloudflare, então os registros são criados por ela.
`noreply@jogos.atamis.uk` é só um remetente: não existe caixa postal para criar.

1. **Plano.** No plano gratuito, o serviço só entrega para endereços verificados na sua conta.
   Para enviar a qualquer convidado é preciso o **Workers Paid**, que inclui 3.000 e-mails por mês.
2. **Domínio.** No painel: Compute > Email Service > Email Sending > **Onboard Domain** e escolha o
   subdomínio `jogos.atamis.uk`. Confira os registros e conclua. Eles ficam em
   `cf-bounce.jogos.atamis.uk`, `cf-bounce._domainkey.jogos.atamis.uk` e `_dmarc.jogos.atamis.uk`
   e não mexem no e-mail de `atamis.uk`.
3. **Token.** Crie um token de API com a permissão **Email Sending: Edit** e nada mais. Com ele dá
   para enviar em nome de qualquer domínio ativado na conta: guarde-o só no `.env` do servidor.
4. **`.env` do servidor:**

   ```env
   SMTP_HOST=smtp.mx.cloudflare.net
   SMTP_PORT=465
   SMTP_USER=api_token
   SMTP_PASS=<token criado no passo 3>
   MAIL_FROM=Jogos entre amigos <noreply@jogos.atamis.uk>
   ```

5. Recrie o contêiner (`docker compose up -d`), crie uma conta de teste com um e-mail seu e veja se
   o aviso "envio de e-mails está desligado" sumiu do painel.

Se não chegar, veja `docker compose logs backend`: `535` é usuário ou token errado, `550` é domínio
não ativado ou destinatário não verificado no plano gratuito, `451` é o limite diário da conta.

Fontes: [SMTP](https://developers.cloudflare.com/email-service/api/send-emails/smtp/),
[subdomínios](https://developers.cloudflare.com/email-service/configuration/subdomains/),
[preços](https://developers.cloudflare.com/email-service/platform/pricing/).

## Regras

- Conta nova só entra depois de abrir o link, que vale 24 horas. Dá para pedir outro, até 3 por hora.
- Contas de antes desta mudança, inclusive as de nome e PIN, continuam entrando.
- Trocar o e-mail no Perfil só vale depois de confirmar no endereço novo.
- **Sem SMTP em produção**, contas novas entram sem confirmar, para ninguém ficar trancado do lado
  de fora. O painel mostra um aviso. Em desenvolvimento, os links aparecem no log do servidor.
- Quem não recebe o e-mail pode ser liberado pelo administrador ("Liberar entrada").
