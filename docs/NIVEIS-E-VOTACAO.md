# Votação no Stop, níveis na Forca e na Memória

## Problema

1. **Stop.** Contestar uma palavra é um botão pequeno (`✗ 0`) dentro de uma tabela larga. Só existe
   voto contra, o voto não pode ser desfeito, e quem contesta nos últimos segundos não dá tempo aos
   outros. Além disso, dá para apertar STOP com tudo em branco.
2. **Forca.** São 3 níveis e 105 palavras, sem nenhuma explicação. A palavra nunca aparece no fim da
   rodada, nem quando o grupo perde. O nome de quem joga aparece em texto comum, igual ao resto.
3. **Memória.** O desenho ocupa cerca de um terço da carta. Não há níveis, e com 12 pares saem sempre
   os mesmos 12 bichos.

## Objetivos

- Stop: um botão de contestar em cada palavra, votação dos outros jogadores e mínimo de respostas para
  apertar STOP, liberado quando ninguém escreve.
- Forca: 5 níveis, explicação de cada palavra, destaque de quem joga e melhorias na partida.
- Memória: desenho em quase toda a carta e 5 níveis, o último com cartas quase iguais.

## Fora do escopo

- **Conferir a letra automaticamente no Stop.** Regra da casa: letra errada só cai se contestarem.
- **Tradução do site.** O site só existe em português. Palavra e explicação ficam no mesmo banco de
  palavras, no mesmo idioma. Um idioma novo exigirá um banco próprio, não uma tradução automática.
- Mudar a pontuação do Stop, o ranking ou as conquistas.
- Banco de dados: nada muda, sem migração. As opções da sala vivem na memória do servidor.

## Regras

### Stop: contestar e votar

- Na revisão, cada palavra aparece numa linha com o nome de quem escreveu e o botão **Contestar**.
- A contestação vale para a **palavra dentro da categoria**, ignorando acento e maiúscula. Se dois
  jogadores escreveram o mesmo, ela cai ou fica para os dois. Quem escreveu a palavra não pode
  contestá-la, e cada autor além do primeiro conta como um "Vale".
- Contestar abre a votação e já conta como "Não vale". Os outros veem **Vale** e **Não vale**, com a
  contagem, no lugar do botão, e podem mudar o voto até o fim da revisão. Se ninguém mantém "Não vale", a
  contestação é retirada.
- **Cai** com mais "Não vale" do que "Vale" entre os votos dados, e pelo menos 2 "Não vale". Se só uma
  pessoa pode votar, basta 1. Com 2, 3 ou 4 jogadores o resultado é o da regra atual (mais da metade dos
  outros); com 5 ou mais, quem não vota deixa de proteger a palavra.
- Vota quem estava na mesa quando a revisão começou e está conectado. O voto de quem cai deixa de contar
  e volta a contar se a pessoa voltar. As palavras de quem saiu continuam na tela, com o nome.
- Abrir uma contestação garante 15 segundos para votar, estendendo a revisão se preciso. As extensões
  somam no máximo 60 segundos. Quando nem isso cabe, contestações novas são recusadas.
- **Pronto** encerra a revisão quando todos os que votam apertam. Uma contestação nova desfaz os "Pronto".
- No fim, cada palavra mostra os pontos que valeu (10, 5 ou 0).

### Stop: mínimo de respostas

- O anfitrião escolhe o mínimo, de 0 até o número de categorias. O padrão é 5 (são 8 categorias).
- O botão STOP mostra quantas respostas faltam e só funciona com o mínimo preenchido.
- Se nenhum jogador mudar nenhuma resposta durante 20 segundos, contados desde o início da rodada ou da
  última mudança, o mínimo deixa de valer para todos até o fim da rodada, e a tela avisa.
- Reenviar o mesmo texto não conta como escrever. Apagar ou trocar conta.
- "Entregar" e o fim do tempo funcionam com qualquer número de respostas. Quem entregou também pode
  apertar STOP. "Todos entregaram" considera só quem ainda está na mesa.

### Forca

- Cinco níveis: Muito fácil, Fácil, Média, Difícil e Muito difícil, com pelo menos 30 palavras cada. O
  último usa palavras raras e objetos pouco conhecidos, como "astrolábio" e "almofariz".
- Cada palavra tem um **tema** (Animal, Objeto, Natureza...) e uma **explicação** de uma frase, que não
  contém a própria palavra.
- O tema aparece desde o começo. A explicação aparece sempre no fim da rodada, junto com a palavra escrita
  com acentos.
- A explicação também abre como **dica**, ao lado da forca, quando metade dos erros permitidos (arredondada
  para cima) já foi gasta. A tela avisa desde o começo com quantos erros ela abre. Com a dica aberta, o
  bônus de quem resolve cai de 50 para 25, porque a dica chega sempre na vez de quem joga depois do erro.
  O fim da rodada diz quanto o bônus valeu.
- **Quem joga:** faixa com o nome em negrito, letra maior, cor de destaque e um ponto pulsando. Na sua
  vez, a faixa muda de cor e diz "Sua vez". A Memória usa a mesma faixa.
- **Melhorias na partida:**
  - Arriscar a palavra inteira, na sua vez. Acertar vale 10 por letra diferente que faltava, mais o bônus
    de quem resolve. É um atalho: rende o mesmo que dizer as letras uma a uma. Errar conta um erro e
    passa a vez. Número errado de letras é recusado, sem custo.
  - Uma linha com a última jogada ("Ana acertou a letra R (2 vezes).").
  - Teclado físico, além dos botões, desligado enquanto se digita a palavra inteira.
  - A palavra não se repete na mesma sala enquanto houver outras no nível.
  - Correção: com mais de 6 erros permitidos, o contador e o boneco paravam no sexto.

### Memória

- O desenho ocupa perto de 80% da carta ou mais. No celular são sempre 4 cartas por linha, e a página
  rola quando há muitas.
- As figuras são sorteadas a cada partida.

| Nível | Cartas | Tempo com as duas viradas |
| --- | --- | --- |
| Muito fácil | objetos bem diferentes | 0,9 s |
| Fácil (padrão, como hoje) | só bichos | 0,9 s |
| Média | o mesmo desenho, com pelo menos 2 detalhes diferentes e 8 cores que se repetem | 1,8 s |
| Difícil | o mesmo desenho e a mesma cor, com pelo menos 2 detalhes diferentes | 1,8 s |
| Muito difícil | cada carta tem outra que difere em **um** detalhe só | 1,8 s |

- Nos três últimos níveis o desenho é feito no próprio site (robô, gato ou casa, um por partida), com 5
  detalhes de 3 variações cada. Emojis mudam em cada aparelho e não têm pares quase iguais.

## Alternativas descartadas

| Ideia | Por que não |
| --- | --- |
| Contar quem não vota como "Vale" (regra atual) | com 8 jogadores, 3 votos contra e nenhum a favor não derrubariam uma palavra errada |
| Contestar a palavra de um jogador só | se dois escreveram o mesmo, derrubar a do outro faria a sua passar de 5 para 10 pontos |
| Prazo fixo, sem contestação nos últimos segundos | obrigaria a aumentar o tempo de revisão de todas as rodadas |
| Pausar o jogo a cada contestação | com 8 jogadores e 8 categorias a revisão pode ter dezenas de palavras; a rodada travaria |
| Voltar a exigir o mínimo quando alguém volta a escrever | o botão piscaria entre liberado e bloqueado |
| Liberar o STOP só para quem está parado | o pedido trata da dificuldade do grupo, não de uma pessoa |
| Explicação visível desde o início na Forca | tira a dificuldade dos níveis altos; o tema já orienta |
| Explicação só no fim | com palavras raras o grupo perderia quase sempre, sem ter como pensar na resposta |
| Buscar palavras e explicações numa API | depende de rede e de terceiros, e a qualidade não é conferida |
| Imagens prontas para a Memória | exigem licença e arquivos, e não garantem "um detalhe só" |

## Riscos

- **Contestar em massa para atrasar o jogo:** as extensões param em 60 segundos por rodada.
- **Apertar STOP logo depois de escrever:** o rascunho leva 0,7 s para ser salvo. O pedido de STOP leva
  as respostas junto, então o servidor conta a versão mais nova.
- **Preencher qualquer coisa para atingir o mínimo:** risco aceito. A contestação tira os pontos, mas não
  devolve o tempo dos outros. Repetir a palavra em duas categorias é legítimo ("Rosa" é nome, flor e cor).
- **STOP em branco depois de 20 segundos de silêncio:** risco aceito, é o que o pedido descreve.
- **Dois jogadores:** quem contesta decide sozinho, porque não há terceiro para votar. É assim hoje.
- **Ver a palavra antes da hora:** o servidor só envia a palavra no fim e a explicação quando a dica
  abre. A Memória continua sem enviar as cartas fechadas.
- **Aba antiga aberta durante a atualização:** as salas vivem na memória e somem quando o servidor
  reinicia, então a pessoa precisa abrir a página de novo para jogar.
- **`mesa-atamis.html`:** a demonstração tem uma cópia própria dos jogos e não recebe estas mudanças. O modo
  `?server=1` dela deixa de mostrar as cartas certas da Memória.
- **Daltonismo:** no nível Média as cartas diferem em 2 detalhes, não só na cor.

## Plano de implementação

Três etapas independentes, cada uma com seus testes e um commit. Depois de cada etapa, `npm test`, os três
typechecks e o build do servidor passam.

### Etapa 1: Stop

`packages/shared/src/games.ts`
- Em `GAME_META.stop.defaults`: `minAnswers: 5`.

`apps/server/src/engine/GamePlugin.ts`
- `onPresence?(state, seats: PlayerSeat[], now): ActionResult<S>`: chamado quando alguém entra, sai, cai ou volta.

`apps/server/src/services/match.service.ts`
- `syncPresence(io, room)`: chama `onPresence`, aumenta a versão, envia o estado e encerra a rodada se for o
  caso. É usado em `onSeatAdded`, `onSeatRemoved`, `RoomManager.handleDisconnect` e na volta por `room:join`.
- `ROUND_GAP_MS` (6 s) e `MATCH_END_DELAY_MS` (4 s) viram `RESULT_MS = 9000`, para dar tempo de ler.

`apps/server/src/plugins/stop/index.ts`
- `StopVote = { by; cat; word; valid }`, com `word` normalizada como na pontuação. Contestação aberta é a que
  tem algum voto `false` válido; não há estado próprio para ela.
- Estado novo: `minAnswers`, `stopReleased`, `voters` (fixado no início da revisão), `seated`, `online`,
  `names`, `done` e `reviewStartedAt`. A janela do rascunho atrasado passa a usar `reviewStartedAt`.
- `callStop` aceita `answers`, grava antes de contar e devolve `TOO_FEW_ANSWERS`. Quem já entregou não muda
  respostas. O temporizador `"idle"` é rearmado a cada mudança real.
- Ações `challenge { targetUserId, category }`, `vote { targetUserId, category, valid }` e `reviewDone`.
  Contestação sem tempo para votar devolve `TOO_LATE`.
- `publicState`: em `ANSWERING`, `minAnswers` e `stopReleased`; na revisão, `contests`
  (`{ cat, authors, against, favor, missing, annulled, myVote }`), `names`, `canVote`, `done` e `voting`; com a
  rodada encerrada, `breakdown` (assim quem recarrega a página também vê os pontos). Presença não muda mais
  nada depois de encerrada.

`apps/web/src/features/games/stop/StopBoard.tsx`, `StopReview.tsx` (novo) e `LobbySettings.tsx`.

Testes em `apps/server/test/stop.test.ts`: cada regra das duas seções do Stop acima, mais um teste em
`salas.test.ts` com conexões reais para queda e volta.

### Etapa 2: Forca

`packages/shared/src/games.ts`
- `DIFFICULTIES = ["MUITO_FACIL","FACIL","MEDIA","DIFICIL","MUITO_DIFICIL"]`, `DIFFICULTY_LABELS` e
  `normalizeDifficulty(value, fallback)`.

`apps/server/src/plugins/forca/words.ts`
- `ForcaWord = { word: string; theme: string; hint: string }` e `WORDS: Record<Difficulty, ForcaWord[]>`.
  `word` tem acentos; as letras do jogo saem por normalização.

`apps/server/src/plugins/forca/index.ts`
- Estado guarda `display`, `theme`, `hint`, `difficulty` e `lastMove`. As palavras já usadas ficam na sala
  (`Room.used`, oferecido ao jogo como `ctx.used`) e saem da lista quando o nível se esgota.
- `guessWord { word }`: compara sem acento, espaço ou hífen. Tamanho diferente devolve `WRONG_LENGTH`.
- O boneco tem 10 traços e avança por `erros / erros permitidos`; o contador mostra o número real.
- `publicState`: `theme`, `difficulty` e `hintAt` sempre; `hint` quando `errors >= hintAt`, que é
  `ceil(maxErrors / 2)`, ou no fim; `word`, `solverId` e `bonus` só no fim. Letra revelada aparece com acento.

`apps/web/src/components/ui/TurnBanner.tsx` (novo), `ForcaBoard.tsx`, `LobbySettings.tsx`.

Testes em `apps/server/test/forca.test.ts`: banco (5 níveis, 30 ou mais por nível, só letras, sem
repetição, explicação sem a palavra); dica abre na metade; palavra só no fim; arriscar certo, errado e
com tamanho errado; sem repetição na partida; acentos.

### Etapa 3: Memória

`packages/shared/src/games.ts`
- `difficulty: "FACIL"` no padrão da Memória. `MEMORIA_FIGURES = ["robo","gato","casa"]`.

`apps/server/src/plugins/memoria/faces.ts` (novo)
- `pickFaces(level, pairs, int): string[]`, com um texto por par: um emoji, ou `figura:cor:detalhes`,
  como `robo:3:01201`. Níveis 3 e 4: soma dos detalhes múltipla de 3, o que garante 2 diferenças entre
  quaisquer duas (81 combinações). Nível 5: cada figura nova troca um detalhe de uma já escolhida.

`apps/server/src/plugins/memoria/index.ts`
- `faces: string[]`; o tempo das duas cartas viradas depende do nível; `difficulty` no estado público.

`apps/web/src/features/games/memoria/CardFace.tsx` (novo) e `MemoriaBoard.tsx`
- Emoji e desenho em SVG. A área do emoji é medida no navegador, porque muda com a fonte de cada aparelho.

Testes em `apps/server/test/memoria.test.ts`: quantidade e unicidade de 6 a 24 pares em todos os níveis;
distância mínima por nível; vizinho a um detalhe no nível 5; tempo por nível; cartas fechadas não vazam.

## Revisão independente

Dois revisores do `egm`, sem acesso à conversa, leram a primeira versão. Nenhum bloqueio. Não rodei os
revisores de estilo nem os de prontidão do plano: quem implementa é quem escreveu, com testes.

| Achado | Decisão |
| --- | --- |
| Derrubar a palavra igual à sua rendia 5 pontos | aceito: a contestação vale para a palavra |
| Quem cai, sai ou entra mudava a maioria | aceito: votantes fixados, só conectados contam |
| Silêncio como "Vale" protege palavras erradas em sala grande | aceito: contam os votos dados, mínimo de 2 |
| "Todos entregaram" travava quando alguém saía | aceito |
| Contestação perto do teto ficava sem os 15 segundos | aceito: é recusada, e há o botão Pronto |
| A dica favorece sempre a mesma cadeira | aceito: bônus cai para 25 com a dica aberta |
| Teclado físico atrapalharia quem digita a palavra | aceito |
| Palavras repetiriam na mesma noite | aceito: a lista é da sala |
| Tempo parado configurável e dois tempos de resultado | aceito: viraram constantes |
| Cartas de 53 px no celular com 24 pares | aceito: 4 por linha |
| Exigir 1 resposta mesmo com o STOP liberado | recusado: o jogo voltaria a travar, que é o que o pedido quer evitar |
| Prazo de revisão fixo | recusado: ver alternativas |
| Um desenho só na Memória, em vez de três | recusado: variam entre partidas, com cerca de 25 linhas cada |
| Adiar a última jogada e o teclado físico | recusado: o pedido inclui melhorar a experiência |
