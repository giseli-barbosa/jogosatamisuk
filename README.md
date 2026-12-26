# Jogos Atamis

Plataforma privada/familiar de jogos multiplayer em tempo real, pensada para
publicação em **jogos.atamis.uk** e alojamento em Docker no mesmo servidor do
Gamão dos Mestres (subdomínio ainda por confirmar em definitivo).

> README escrito pela Palma (assistente da Giseli) ao montar o repositório, a
> partir da arquitetura definida na conversa do Qwen «Arquitetura Web
> Multiplayer». O código foi extraído dessa conversa e completado pedindo ao
> Qwen os arquivos em falta (partes 1–6H; a partir da parte 6C foi usado o
> modelo Qwen3.8-Max, após o limite do Qwen4-Max na conta gratuita).

## Jogos

- **Stop** (adedonha) — prioridade número um: primeiro jogo a ficar completo e
  testável de ponta a ponta.
- **Forca** — cinco níveis de palavras, com tema, dica e explicação.
- **Memória** — cinco níveis, de objetos bem diferentes a cartas quase iguais.

Regras dos níveis e da votação do Stop: [docs/NIVEIS-E-VOTACAO.md](docs/NIVEIS-E-VOTACAO.md).
Regras da sala, quem as muda e treino sozinho: [docs/SALA-E-TREINO.md](docs/SALA-E-TREINO.md).

Com salas, lobby, espectadores, temas visuais por sala, reações, ranking,
histórico e conquistas.

## Arquitetura

Monorepo npm workspaces:

- `apps/web` — Next.js (App Router), porta 3005. BFF na mesma origem (zero
  CORS): as rotas `src/app/api/auth/[...path]` e `src/app/api/admin/[...path]`
  fazem proxy para o servidor.
- `apps/server` — Socket.IO + Express, porta 3006. Servidor autoritativo:
  estado quente em RAM, estado frio em SQLite via Prisma
  (`apps/server/prisma/schema.prisma`). Reações nunca tocam na base de dados.
- `packages/shared` — contratos partilhados: domínio, eventos Socket.IO e
  definições dos jogos.
- `mesa-atamis.html` — demo autónoma (bots, espectadores, temas), versão
  corrigida após revisão adversarial; pode ligar-se a um servidor real com
  `?server=1&sala=CODIGO`.
- `infra/cloudflared/config.yml` — ingress do Cloudflare Tunnel. A ordem
  importa: `^/socket.io/.*` para `127.0.0.1:3006` antes do catch-all para
  `127.0.0.1:3005`.
- `docker-compose.yml` — rede `jogos-net`, volume `jogos-db`, portas ligadas
  só a `127.0.0.1`, healthchecks e limites de RAM/CPU.

Autenticação por cookie httpOnly no handshake do Socket.IO. Respostas ack no
formato `{ ok: true, data }` / `{ ok: false, error: { code, message } }`.
`game:state` tem `version` monotónica e `deadlineAt` autoritativo.

## Desenvolvimento local

Requer Node ≥ 22 e npm ≥ 10.

```bash
cp .env.example .env   # preencher valores reais; nunca versionar o .env
echo 'DATABASE_URL=file:./dev.db' > apps/server/.env                      # lido pelo Prisma
echo 'NEXT_PUBLIC_SOCKET_URL=http://localhost:3006' > apps/web/.env.local  # lido pelo Next
npm install
npm run db:generate
npm run db:deploy      # aplica as migrações
npm run db:seed
npm run dev:server     # terminal 1 — porta 3006
npm run dev:web        # terminal 2 — porta 3005
```

Abra sempre por `http://localhost:3005` (o servidor recusa outras origens).

Se o seu banco local foi criado antes com `db:push`, marque a migração inicial
uma única vez antes do `db:deploy`:
`cd apps/server && npx prisma migrate resolve --applied 0_init`.

Verificações: `npm test` (os três jogos, contas, salas e painel, num banco temporário), `npm run typecheck:shared`,
`typecheck:server`, `typecheck:web` e `npm run smoke` (com os serviços a
correr; o PIN do admin vai na variável `ADMIN_PIN`).

Avaliação e próximos passos: [docs/AVALIACAO.md](docs/AVALIACAO.md).

## Contas, convites e painel

- **Conta:** nome, e-mail e senha em `/cadastro` ou por convite de acesso. É preciso
  confirmar o e-mail para entrar (o link pede a senha). Entra-se com e-mail ou nome.
- **Nome e PIN** de contas antigas continuam valendo. No Perfil, a pessoa
  acrescenta e-mail e senha e mantém o histórico; a senha substitui o PIN.
- **Convite para a sala:** `/entrar/CODIGO`, ou `/entrar/CODIGO?assistir=1` para
  só assistir. Quem não tem conta entra ou se cadastra e volta para a sala.
- **Painel** (`/admin`): contas com papel de administrador. `ADMIN_NAME` com
  `ADMIN_PIN` entra sempre, e essa conta não pode ser rebaixada nem desativada.
  A aba "Registro" mostra o que cada administrador fez.
- **Cadastro só com convite:** chave na aba "Convites" do painel, desligada por padrão. Ligada, só
  cria conta quem tem convite de acesso ou o link de uma sala aberta.
- **E-mails** (confirmação e nova senha): configuração e regras em
  [docs/EMAIL.md](docs/EMAIL.md). Em desenvolvimento, os links aparecem no log do servidor.
- **Próximos passos do painel:** [docs/PROPOSTA-ADMIN.md](docs/PROPOSTA-ADMIN.md).

## Docker

```bash
docker compose up -d --build
docker compose logs -f
```

Backup da base de dados: `npm run backup` (`scripts/backup-db.sh`).

Antes de atualizar o servidor, e para voltar atrás: [docs/DEPLOY.md](docs/DEPLOY.md).

## Estado e próximos passos

1. Montar e testar o monorepo de ponta a ponta, começando pelo **Stop**.
2. Confirmar o subdomínio (provável `jogos.atamis.uk`), evitar conflitos de
   portas/processos com o Gamão dos Mestres, reverse proxy com WebSockets para
   o Socket.IO, HTTPS e variáveis de ambiente próprias.
3. Instalar em Docker no servidor quando estiver pronto. Até lá, este
   repositório é a casa do código; qualquer máquina é apenas ferramenta de
   desenvolvimento.

## Origem dos arquivos

- Extraídos da conversa do Qwen: arquitetura, contratos, Prisma, Docker,
  infra e parte do código web/servidor.
- Pedidos ao Qwen em falta e gerados por ele: partes 1–6H (infraestrutura,
  páginas, lobby/espectadores/temas, versões finais de arquivos corrigidos,
  plugins dos três jogos, tabuleiros e `mesa-atamis.html` corrigida).
- Escritos pela Palma: este README e a organização da pasta/repositório.
