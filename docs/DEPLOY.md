# Atualizar o servidor e voltar atrás

Os comandos rodam na pasta do repositório, no servidor.

## Antes de atualizar

1. Anote a versão que está no ar: `git rev-parse --short HEAD`.
2. Faça o backup: `sh scripts/backup-db.sh`. Anote o nome do arquivo gerado em `backup/`.
3. Guarde as imagens atuais, para voltar sem reconstruir:

   ```bash
   docker tag jogos-atamis-backend jogos-atamis-backend:anterior
   docker tag jogos-atamis-frontend jogos-atamis-frontend:anterior
   ```

## Atualizar

```bash
git pull
docker compose up -d --build
```

O servidor aplica as migrações do banco ao subir. Elas só acrescentam colunas e tabelas.
Ao subir, e depois uma vez por dia, ele também apaga as contas que nunca confirmaram o e-mail nem
entraram em 7 dias. O log mostra só a quantidade; para reaver alguma, é preciso o backup.

## Conferir depois

1. `https://jogos.atamis.uk/api/health` responde 200.
2. Entre com uma conta antiga (inclusive uma de nome e PIN, se houver).
3. Numa janela anônima, crie uma conta com um e-mail seu, abra o link e confirme com a senha.
4. Em `/esqueci-senha`, troque a senha dessa conta.
5. No Resend, em [Emails](https://resend.com/emails), as mensagens aparecem como **Delivered**.
6. `https://backgammon.atamis.uk/` continua respondendo 200.
7. `docker compose logs backend` sem "Resend recusou o envio" nem "teto diário".

## Voltar atrás

Há dois caminhos. Prefira o primeiro: ele não perde nada do que foi feito depois da atualização.

### 1. Voltar só o código

O banco novo funciona com a versão anterior. Antes, porém: uma versão **sem confirmação de e-mail**
deixaria entrar as contas que ainda não confirmaram. Desative essas contas enquanto a versão nova
ainda está no lugar:

```bash
docker compose run --rm --no-deps backend node -e "const {PrismaClient}=require('@prisma/client'); const db=new PrismaClient(); db.user.updateMany({where:{mustVerifyEmail:true},data:{isActive:false}}).then((r)=>console.log('desativadas:',r.count))"
```

Uma versão **sem a aba "Registro"** ignora a chave "Cadastro só com convite": o cadastro volta a ficar
aberto para todos. Ela também não grava ações no registro nem mostra o motivo da desativação. Nada
disso se perde: volta a valer quando você atualizar de novo.

Depois troque as imagens:

```bash
docker compose stop
docker tag jogos-atamis-backend:anterior jogos-atamis-backend
docker tag jogos-atamis-frontend:anterior jogos-atamis-frontend
docker compose up -d --no-build
```

Ao atualizar de novo, reative pelo painel as contas que quiser (botão "Ativar").
Faça isso já na versão nova: a limpeza espera 7 dias a contar da reativação antes de apagar uma conta
que continue sem confirmar.

### 2. Restaurar o backup

Só se os dados estragaram. **Contas e partidas criadas depois do backup somem.** O banco atual fica
guardado no volume antigo, sem alteração.

1. Pare tudo e restaure num volume novo, trocando o nome do arquivo pelo do seu backup:

   ```bash
   docker compose stop
   docker volume create jogos-atamis_jogos-db-restaurado
   docker run --rm -v jogos-atamis_jogos-db-restaurado:/data -v "${PWD}/backup:/backup:ro" alpine:3.20 sh -c "gunzip -c /backup/jogos-AAAAMMDD-HHMMSS.db.gz > /data/jogos.db && chown -R 100:101 /data"
   ```

2. Crie `docker-compose.override.yml`, que o Compose lê sozinho, apontando para o volume novo:

   ```yaml
   volumes:
     jogos-db:
       name: jogos-atamis_jogos-db-restaurado
       external: true
   ```

3. Suba: `docker compose up -d --no-build` (para voltar também o código, troque as imagens antes).
4. Os próximos backups precisam do volume novo, inclusive o agendado:
   `VOLUME_NAME=jogos-atamis_jogos-db-restaurado sh scripts/backup-db.sh`.
