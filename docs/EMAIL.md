# E-mails do site

O servidor envia cinco mensagens pela API do [Resend](https://resend.com): confirmação de e-mail,
link de nova senha, boas-vindas, aviso de senha alterada e "este e-mail já tem uma conta". Domínio, registros DNS e chave são só
desta plataforma. `noreply@jogos.atamis.uk` é apenas um remetente: não existe caixa postal.

## Ativar com o Resend

1. **Domínio.** Em [Domains](https://resend.com/domains), `jogos.atamis.uk` (região `eu-west-1`)
   precisa estar como **Verified**. Se estiver pendente, compare os registros da tela com os da
   Cloudflare (nome, valor e "Somente DNS", sem proxy) e peça a verificação de novo.
2. **Chave.** Em [API Keys](https://resend.com/api-keys), crie uma chave com a permissão
   **Sending access** e o domínio **jogos.atamis.uk**. Ela só envia, e só por esse domínio.
   O valor aparece uma única vez.
3. **`.env` do servidor** (nunca no Git):

   ```env
   RESEND_API_KEY=re_xxxxxxxxx
   MAIL_FROM=Jogos entre amigos <noreply@jogos.atamis.uk>
   ```

   `MAIL_FROM` é opcional; esse já é o padrão. O endereço precisa ser do domínio verificado.
4. **Reinicie:** `docker compose up -d` recria o contêiner com o novo `.env`.

## Testar o envio

1. Entre no painel: o aviso "O envio de e-mails está desligado" deve ter sumido. Isso mostra que a
   chave foi lida, não que ela é válida.
2. Numa janela anônima, crie uma conta em `/cadastro` com um e-mail seu.
3. Abra a mensagem, confira o remetente e se não caiu no spam, e confirme pelo link, com a senha.
4. Em `/esqueci-senha`, peça uma nova senha com o mesmo e-mail e conclua a troca.
5. Em [Emails](https://resend.com/emails), as mensagens devem aparecer como **Delivered**.

Para testar no seu computador, ponha a chave no `.env` da raiz e reinicie o servidor. Use um e-mail
seu ou `delivered@resend.dev`; endereços inventados voltam e prejudicam a reputação do domínio.
Pelo mesmo motivo, não rode `npm run smoke` com a chave configurada.

## Se não chegar

Procure "Resend recusou o envio" ou "teto diário de e-mails atingido" em
`docker compose logs backend`:

| Erro | O que fazer |
| --- | --- |
| `401` | Chave errada, apagada ou inativa: crie outra |
| `403 validation_error` | Domínio não verificado, ou `MAIL_FROM` de outro domínio |
| `403 restricted_api_key` / `suspended_api_key` | Chave inativa ou suspensa: veja em API Keys |
| `429 daily_quota_exceeded` / `monthly_quota_exceeded` | Limite do plano atingido |
| Tempo esgotado ou `5xx` | Falha passageira: o servidor já tentou duas vezes; peça outro link |

O plano gratuito permite 100 e-mails por dia e 3.000 por mês. **O limite é da conta do Resend, não do
domínio nem da chave:** se outra plataforma usar a mesma conta, as duas dividem essa cota.

Fontes: [envio](https://resend.com/docs/api-reference/emails/send-email),
[erros](https://resend.com/docs/api-reference/errors),
[limites](https://resend.com/docs/knowledge-base/account-quotas-and-limits).

## Regras

- Conta nova só entra depois de abrir o link e digitar a senha. O link vale 24 horas, e pedir outro
  anula o anterior. Quem não criou a conta, mas recebeu o link, não consegue ativá-la sem a senha;
  para ficar com o endereço, usa "Esqueci a senha".
- Se o e-mail do cadastro ou da troca no Perfil já é de outra conta, a tela responde igual e o dono
  recebe um aviso no lugar do link.
- Conta que nunca confirmou nem entrou libera o nome e o e-mail quando o link vence: o próximo
  cadastro igual a substitui. Depois de 7 dias, o servidor a apaga.
- Contas de antes desta mudança, inclusive as de nome e PIN, continuam entrando.
- Trocar o e-mail no Perfil só vale depois de confirmar no endereço novo.
- **Sem `RESEND_API_KEY` em produção**, contas novas entram sem confirmar, para ninguém ficar trancado
  do lado de fora. O painel mostra um aviso. Em desenvolvimento, os links aparecem no log do servidor.
- Quem não recebe o e-mail pode ser liberado pelo administrador ("Liberar entrada").

### Limites de envio

| Limite | Valor |
| --- | --- |
| Confirmação ou nova senha, por conta | 3 por hora |
| Confirmação ou aviso, por endereço | 3 por hora |
| Cadastro sem convite, reenvio, nova senha e troca de e-mail, por IP | 10 por hora, 20 por dia |
| Todos os envios do site (`MAIL_DAILY_LIMIT`) | 90 em 24 horas |
| Desses, cadastro e confirmação | até 2/3 (60) |

O que o Resend recusa não conta. Pessoas na mesma rede dividem o limite por IP; numa festa, mande um
convite de acesso pelo painel, que fica fora dele. Com o teto do dia atingido, a conta é criada, mas a
confirmação não sai: libere pelo painel.
