# Sala compartilhada e treino sozinho

Como a sala guarda as regras, quem pode mudá-las e o que acontece quando alguém joga sem oponente.
Registrado em 26/12/2026, a partir de dois defeitos relatados depois do PR nº 8.

## Princípio

O estado da sala vive no servidor. A tela mostra o que a sala tem e nunca guarda uma versão própria
que os outros não veem.

## Configuração da sala

**O defeito.** O painel guardava as escolhas do anfitrião só no navegador dele, até o clique em
"Aplicar configurações". Quem escolhia "Difícil" e clicava direto em "Iniciar partida" via "Difícil"
no painel, mas a sala, os outros jogadores e a partida continuavam no nível antigo.

**Como ficou**

| Situação | Comportamento |
| --- | --- |
| O anfitrião muda uma regra | Vale na hora. Não existe mais o botão "Aplicar". |
| Vários cliques seguidos, ou arrastar um controle | As mudanças são juntadas e enviadas em ordem, uma de cada vez. |
| Categorias do Stop | São salvas ao sair do campo. Menos de 2 ou mais de 12 não são salvas, e o campo avisa. |
| O servidor recusa a mudança | O painel volta ao valor da sala e mostra o motivo. |
| Iniciar logo depois de mudar | O início espera a última mudança ser salva. |
| Quem não é anfitrião | Vê o mesmo painel, sem poder mexer, a lista "Regras desta sala" na mesa e um aviso a cada mudança. |
| Quem entra depois | Recebe a configuração que vale naquele momento. |
| Partida em andamento | As regras ficam travadas para todos. O anfitrião pode encerrar a partida. |
| Desativar espectadores com gente assistindo | Pede um segundo clique e avisa quem sai. |
| Mudar uma regra depois de alguém ficar pronto | A pessoa continua pronta, mas é avisada da mudança. |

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
mesma regra. Sozinho, o anfitrião não precisa clicar em "Estou pronto".

**O que não conta.** Treino terminado fica no banco como `PRACTICE`: aparece no painel administrativo como
"treino" e não entra em ranking, histórico nem medalhas. Sem isso, bastaria jogar sozinho para subir no
ranking. É treino a partida em que uma pessoa só jogou, do início ao fim. Se alguém sentar no meio, vira
partida normal. Se havia oponente e ele saiu, continua sendo partida normal.

## Presença durante a partida

- **Cair na própria vez** (Forca e Memória): a mesa espera até 10 segundos e passa a vez, sem contar erro.
  Quem volta antes disso recupera o prazo que tinha, sem ganhar mais.
- **Quem está desconectado** é pulado até voltar.
- **Quem estava fora quando a rodada começou** entra na fila ao voltar.
- **Quem senta no meio** joga por último naquela volta.
- **Quem sai** mantém nome e pontos no resultado, e os pares já virados. As cartas não ficam abertas para o próximo.
- **Sala vazia**: quem entrar primeiro vira o anfitrião.
- **Mesma conta em duas abas**: vale a mais nova. A antiga avisa e oferece voltar.
- **Relógio**: a contagem usa a hora do servidor, e não a do aparelho.

## Fora desta entrega

- **Empate**: a vitória ainda vai só para o primeiro da lista.
- **Medalhas** aparecem com o código interno, e não com um nome.
- **Queda do servidor**: as salas vivem na memória e se perdem quando ele reinicia.
