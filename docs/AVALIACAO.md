# Avaliação do Jogos Atamis (23/12/2026)

Base: commit `9781f7a`. Foco no Stop. Não houve revisores independentes: a
avaliação e as correções foram feitas pelo mesmo agente.

## Situação

Como estava no repositório, o projeto não iniciava: o servidor parava num
comando do SQLite e a web não compilava. Depois das correções, o ambiente sobe,
o build de produção passa e o Stop roda com três jogadores.

## Corrigido

| Problema | Correção | Como foi verificado |
|---|---|---|
| Servidor e seed falhavam no `PRAGMA busy_timeout` | `$queryRawUnsafe` | seed e servidor no ar |
| Web dava erro 500 (comentário `//` no CSS) | linha removida | tela de login |
| STOP apagava o que se estava digitando | o rascunho é enviado quando a revisão começa; o servidor aceita por 1,5 s | tela real e testes |
| Quem sentava no meio fazia a partida não ser gravada | `upsert` do jogador | histórico pela web |
| Ranking e perfil sem proxy | rotas `/api/ranking` e `/api/me` | resposta 200 |
| `smoke` falhava | marca "pronto" de novo, respeita o limite de ações, nome único | `SMOKE OK` |
| Faltava `/api/health` | rota criada | resposta 200 |
| Docker: sem migrações, sem `public/`, Prisma gerado depois da compilação, sem lockfile | arquivos criados e ordem trocada | migração aplicada num banco vazio; **imagens não construídas** |
| Sem testes | `npm test` com 5 testes do Stop | 5 passam |

## Ainda não verificado

- `docker compose up --build`: o Docker Desktop estava desligado. A imagem
  Alpine pode exigir `apk add openssl` para o Prisma.
- F5 e queda de conexão durante a rodada.
- Quem já tinha um banco criado com `db push` e passar a usar migrações precisa
  marcar a inicial como aplicada:
  `npx prisma migrate resolve --applied 0_init` (em `apps/server`).

## Problemas abertos e propostas

Ordem sugerida.

| # | Problema | Proposta | Precisa de decisão? |
|---|---|---|---|
| 1 | Resposta com letra errada pontua se ninguém contestar | manter: só cai por contestação | decidido: é regra da casa, sem checagem automática |
| 2 | Empate dá vitória a um só (o ranking mostra vitórias com 0 ponto) | feito em 26/12: vitória partilhada; sem vencedor se todos zerarem. Partidas antigas não são recalculadas | decidido |
| 3 | STOP pode ser apertado com tudo em branco | exigir todas as categorias preenchidas | sim |
| 4 | Dependências com falhas conhecidas (`next`, `zod`, `prisma`) | atualizar em tarefa própria, com os testes | não |
| 5 | Cronômetro usa o relógio do aparelho | feito em 26/12: usa o evento `time:sync` | não |
| 6 | Contestação não pode ser desfeita | o botão alterna o voto | não |
| 7 | Anfitrião não tem botão para encerrar rodada ou partida | feito em 26/12, para a partida e para a rodada | não |
| 8 | Salas somem quando o servidor reinicia | feito em 26/12: aceito, com aviso na tela; as partidas órfãs viram interrompidas quando o servidor sobe | decidido |

## Melhorias

- CI no GitHub: instalar, `npm test`, checagem de tipos e build.
- Teste de ponta a ponta do Stop com vários clientes, no lugar de roteiro manual.
- `.gitattributes` para fixar o fim de linha.

## Risco da correção do STOP

Durante 1,5 s depois do STOP, um cliente alterado poderia ver as respostas dos
outros e reenviar as suas. Para um grupo familiar o risco é baixo. Para fechar,
o servidor pode esperar os rascunhos antes de revelar a tabela.
