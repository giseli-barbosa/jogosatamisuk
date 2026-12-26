# Sala compartilhada e treino sozinho

Como a sala guarda as regras, quem pode mudá-las e o que acontece quando alguém joga sem oponente.
Registrado em 26/12/2026, a partir de dois defeitos relatados depois do PR nº 8.

## Princípio

O estado da sala vive no servidor. A tela mostra o que a sala tem e nunca guarda uma versão própria
que os outros não veem. A única exceção é o texto das categorias do Stop enquanto é digitado, e por
isso a partida não começa com esse texto por salvar.

## Configuração da sala

**O defeito.** O painel guardava as escolhas do anfitrião só no navegador dele, até o clique em
"Aplicar configurações". Quem escolhia "Difícil" e clicava direto em "Iniciar partida" via "Difícil"
no painel, mas a sala, os outros jogadores e a partida continuavam no nível antigo.

**Como ficou**

| Situação | Comportamento |
| --- | --- |
| O anfitrião muda uma regra | Vale na hora. Não existe mais o botão "Aplicar". |
| Vários cliques seguidos, ou arrastar um controle | As mudanças são juntadas e enviadas em ordem, uma de cada vez. |
| Categorias do Stop | São salvas ao sair do campo. Se a lista tiver menos de 2 ou mais de 12, ou se o envio falhar, o texto fica no campo com o aviso "Não salvo", e a partida não começa até corrigir ou voltar à lista da sala. |
| Tirar categorias | O mínimo de respostas para o STOP desce junto, se passar do número de categorias. |
| O servidor recusa a mudança, ou a conexão cai | O painel volta ao valor da sala e mostra o motivo. As outras mudanças feitas junto continuam valendo. |
| Iniciar logo depois de mudar | O início espera a última mudança ser salva. Se ela for recusada, a partida não começa. |
| Quem não é anfitrião | Vê o mesmo painel, sem poder mexer, a lista "Regras desta sala" na mesa e um aviso com o que mudou. Mudanças seguidas saem num aviso só. |
| Quem entra depois | Recebe a configuração que vale naquele momento. |
| Partida em andamento | As regras ficam travadas para todos. O anfitrião pode encerrar a partida. |
| Desativar espectadores com gente assistindo | Pede um segundo clique e avisa quem sai. |
| Mudar uma regra depois de alguém ficar pronto | A pessoa continua pronta, mas é avisada da mudança. |
| Revanche | Começa sem pedir "Estou pronto" de novo. |
| O anfitrião sai ou cai | Ao sair, ou 30 segundos depois de cair, o posto passa para outra pessoa da sala. Ele não o recupera ao voltar. |

A lista de regras de cada jogo, com faixas e padrões, fica em `normalizeSettings`
(`packages/shared/src/settings.ts`). A sala e os três jogos usam essa mesma função; valores fora da
faixa são ajustados, e regras que o jogo não tem são descartadas.

## Treino sozinho

Vale para os três jogos.

- **Forca**: a vez volta sempre para a mesma pessoa, até descobrir a palavra ou gastar os erros.
- **Stop**: preenche, diz STOP e confere as próprias palavras. Sem oponente não há contestação, então
  toda palavra preenchida vale 10 pontos, como manda a regra da casa: letra errada só cai por contestação.
- **Memória**: a pessoa joga até achar todos os pares.

**O aviso.** Ao iniciar sem outra pessoa conectada à mesa, a tela pergunta "Treinar sozinho?" e oferece
"Treinar sozinho", "Esperar alguém" e "Copiar convite". Se alguém sentar com o aviso aberto, ele se fecha.
Quem confere é o servidor: sem a confirmação, ele recusa o início com `SOLO_CONFIRM`. A revanche segue a
mesma regra, menos logo depois de um treino: "Treinar de novo" começa direto. Sozinho, o anfitrião não
precisa clicar em "Estou pronto". Se ele só assiste e há uma pessoa à mesa, o aviso diz o nome dela.

**O que não conta.** Treino terminado fica no banco como `PRACTICE`: aparece no painel administrativo como
"treino" e não entra em ranking, histórico nem medalhas. Sem isso, bastaria jogar sozinho para subir no
ranking. O que decide é o começo: partida iniciada por uma pessoa só é treino até o fim, mesmo que alguém
sente depois. Para valer, o anfitrião encerra o treino e começa outra. Partida iniciada com oponente é
normal até o fim, mesmo que ele saia.

**Quem chega durante um treino** entra assistindo, pode sentar e jogar, e o anfitrião é avisado. Se a sala
não permite espectadores, a pessoa vai direto para a mesa.

## Presença durante a partida

- **Cair na própria vez** (Forca e Memória): a mesa espera até 10 segundos e passa a vez, sem contar erro.
  Quem volta antes disso recupera o prazo que tinha, sem ganhar mais.
- **Quem está desconectado** é pulado até voltar.
- **Quem estava fora quando a rodada começou** entra na fila e no placar ao voltar. Quem não volta não leva derrota.
- **O lugar de quem cai** fica guardado por 30 segundos (`SEAT_TTL_SECONDS`). Depois disso, enquanto a partida
  durar, quem já jogava pode voltar ao lugar, se houver vaga. A partida só é interrompida quando não resta
  nenhum lugar ocupado.
- **Quem é expulso** no meio da partida pode voltar assistindo, mas só senta de novo se o anfitrião o puser à mesa, ou na próxima partida.
- **Cair na revisão do Stop, ou logo antes dela**: os outros esperam até 10 segundos, para recarregar a página não custar a chance de contestar.
- **Encerrar ou sair na tela do último resultado** não anula a partida, que já estava decidida.
- **Quem senta no meio** joga por último naquela volta.
- **Quem sai** mantém nome e pontos no resultado, e os pares já virados. As cartas não ficam abertas para o próximo.
- **Sala vazia**: quem entrar primeiro vira o anfitrião.
- **Mesma conta em duas abas**: vale a mais nova. A antiga avisa, deixa de mandar comandos e oferece voltar.
- **Relógio**: a contagem usa a hora do servidor, e não a do aparelho.

## Resultado e empate

- **Mesma pontuação, mesma colocação**: 1, 1, 3. Quem empata em primeiro vence junto: cada um ganha a vitória
  no ranking e as medalhas "Primeira Vitória" e "Tricampeão", se for o caso.
- **Todos com zero ponto**: ninguém vence. O resultado, o histórico e o painel dizem "sem vencedor".
- **Ranking**: mesmas vitórias e mesmos pontos dão a mesma posição.
- **Partidas antigas** ficam como foram gravadas: a regra vale para as que terminam a partir de agora.
- **Medalhas** aparecem com o nome e com quem as ganhou.

## Encerrar a rodada

O anfitrião tem "Encerrar rodada" ao lado de "Encerrar partida". Encerrar a rodada conta os pontos feitos até ali;
encerrar a partida anula tudo, a não ser que a última rodada já tenha sido contada. No Stop, o primeiro uso
para o preenchimento e abre a revisão, e o segundo encerra a revisão. A Memória tem uma rodada só, então a
partida termina junto. Depois de a rodada ser contada, o botão fica desligado e o servidor recusa o pedido
com `ROUND_OVER`. O mesmo vale se a rodada mudou de fase enquanto o pedido estava a caminho: um STOP de última
hora não faz o anfitrião acabar com a revisão sem querer. Na Memória, o par já virado conta.

## Letra do Stop

A letra não se repete na sala até as 19 saírem, mesmo de uma partida para outra, e nunca na mesma partida. É a mesma lista que evita
repetir palavras na Forca.

## Queda do servidor

As salas vivem na memória e se perdem quando o servidor reinicia. Quem estava numa delas vê, ao reconectar, que
a sala não existe mais, que o servidor talvez tenha reiniciado, e um botão para o salão. A tela não afirma o
motivo, porque a sala também some por ficar vazia ou por ação do administrador. Se foi a sessão que acabou, a
tela diz isso. Ao subir, o servidor marca como interrompidas as partidas que ficaram "em andamento" e apaga as
sessões vencidas ou encerradas, o que ele repete uma vez por dia.

## Fora desta entrega

- **Oponente que sai cedo**: a partida continua valendo ranking para quem ficou, sem ninguém para contestar no Stop.
- **Conferir as palavras no treino de Stop**: não dá para derrubar a própria palavra.
- **Letras que faltaram na Forca**, no tema Pergaminho: aparecem em dourado sobre fundo claro no fim da rodada, com
  contraste de até 3,5. A palavra inteira aparece logo abaixo, em texto escuro.
