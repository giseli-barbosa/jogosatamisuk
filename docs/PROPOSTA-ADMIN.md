# Proposta: controle administrativo

Situação em 24/12/2026. Nada desta lista foi implementado, salvo o que está em "Já existe".

## Já existe

| Área | O que dá para fazer |
| --- | --- |
| Visão geral | Total de usuários, salas abertas, partidas do dia, aviso de e-mail desligado |
| Usuários | Buscar, ativar e desativar, promover e rebaixar, link de nova senha, liberar sem confirmar o e-mail |
| Salas ao vivo | Ver quem está em cada sala e encerrar |
| Partidas | As 50 mais recentes, com placar |
| Convites | Criar, limitar usos e validade, revogar |

## Lacunas encontradas

1. **Nada fica registrado.** Não há como saber qual administrador desativou uma conta ou encerrou uma sala.
2. **O cadastro é aberto.** Quem achar o site cria conta; o convite de acesso não restringe nada.
3. **A chave mestra não tem segundo fator.** O `ADMIN_PIN` tem no máximo 12 caracteres e abre tudo.
4. **Desativar não guarda motivo nem prazo**, e a pessoa só vê "senha incorreta".
5. **Não há ficha do usuário:** partidas, sessões abertas e quem convidou ficam só no banco.
6. **Listas cortadas:** 200 usuários e 50 partidas, sem páginas nem filtros.
7. **Só dá para encerrar a sala inteira**, não remover uma pessoa.
8. **Contas nunca confirmadas ficam para sempre**, ocupando o nome e o e-mail.

## Proposta

### Etapa 1: controle básico (recomendada)

- **Registro de ações:** quem fez, o quê, com quem e quando, em uma aba "Registro". O Gamão tem a
  tabela e a tela (`logSecurityEvent`, `AuditPage`), que podem ser adaptadas.
- **Cadastro só com convite:** chave liga/desliga no painel. Ligada, só cria conta quem tem convite de
  acesso ou link de uma sala aberta.
- **Desativar com motivo**, mostrado à pessoa quando ela acerta a senha.
- **Limpeza de contas não confirmadas** depois de 7 dias, se nunca entraram.

### Etapa 2: atendimento

- **Ficha do usuário:** partidas, sessões, quem convidou e "sair de todos os aparelhos".
- **Filtros e páginas** em usuários (aguardando confirmação, desativados, administradores) e partidas.
- **Remover uma pessoa da sala** sem encerrar a partida dos outros.
- **E-mail de teste** pelo painel, para conferir o envio.

### Etapa 3: proteção da conta de administrador

- **Segundo fator** por aplicativo (TOTP), adaptado do Gamão (`twoFactor.ts`, `TwoFactorSetup.tsx`).
- **Chave mestra só para emergência:** `ADMIN_PIN` mais longo e aviso por e-mail a cada uso.

### Fora da proposta

Financeiro, torneios, clubes, temas, papéis detalhados e relatórios, que existem no Gamão: não há uso
para eles nesta fase.
