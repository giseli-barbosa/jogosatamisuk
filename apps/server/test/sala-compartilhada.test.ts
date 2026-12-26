// Configuração, presença e início de partida: tudo isso é da sala, e todos veem o mesmo.
import { after, before, test } from "node:test";
import assert from "node:assert/strict";
import type { Socket } from "socket.io-client";
import { emit, once, startServer } from "./helpers";

let app: Awaited<ReturnType<typeof startServer>>;
before(async () => { app = await startServer(); });
after(() => app.stop());

let count = 0;
const wait = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

/** Conta nova, com conexão que guarda o último estado recebido da sala e do jogo. */
async function person() {
  count += 1;
  const account = await app.account("Pessoa" + count);
  const socket = await app.socket(account.cookie);
  return { ...account, ...track(socket) };
}

function track(socket: Socket) {
  const seen: { lobby: any; game: any; ended: any[]; rounds: any[]; closed: any } =
    { lobby: null, game: null, ended: [], rounds: [], closed: null };
  socket.on("lobby:updated", (payload) => { seen.lobby = payload; });
  for (const event of ["game:started", "game:state"]) socket.on(event, (payload) => { seen.game = payload; });
  socket.on("round:ended", (payload) => seen.rounds.push(payload));
  socket.on("match:ended", (payload) => seen.ended.push(payload));
  socket.on("room:closed", (payload) => { seen.closed = payload; });
  return { socket, seen };
}

async function until(check: () => unknown, what: string, ms = 3000) {
  for (const end = Date.now() + ms; Date.now() < end; await wait(20)) if (check()) return;
  assert.fail(what);
}

/** Sala com o anfitrião e mais `others` pessoas sentadas. */
async function table(gameSlug: string, others: number, settings = {}) {
  const host = await person();
  const created = await emit(host.socket, "room:create", { gameSlug, settings });
  const code = created.data.room.code as string;
  const people = [host];
  for (let i = 0; i < others; i += 1) {
    const guest = await person();
    assert.equal((await emit(guest.socket, "room:join", { roomCode: code })).data.role, "player");
    people.push(guest);
  }
  return { code, host, people };
}

async function start(people: { socket: Socket }[]) {
  for (const { socket } of people) await emit(socket, "lobby:ready", { ready: true });
  const reply = await emit(people[0].socket, "game:start");
  assert.equal(reply.ok, true, JSON.stringify(reply.error));
  return reply.data.matchId as string;
}

const act = (who: { socket: Socket }, action: Record<string, unknown>) => emit(who.socket, "game:action", { action });

const CHANGES: Record<string, Record<string, unknown>> = {
  forca: { difficulty: "MUITO_DIFICIL", rounds: 2, maxErrors: 8, turnSeconds: 60 },
  stop: { minAnswers: 2, rounds: 2, roundSeconds: 120, reviewSeconds: 20, categories: ["Nome", "Cor", "Fruta"] },
  memoria: { difficulty: "DIFICIL", pairs: 8, turnSeconds: 20 },
};

for (const gameSlug of Object.keys(CHANGES)) {
  test(gameSlug + ": a mudança do anfitrião chega a todos, a quem entra depois e à partida", async () => {
    const { code, host, people } = await table(gameSlug, 1);
    const guest = people[1];
    const change = CHANGES[gameSlug];

    const denied = await emit(guest.socket, "lobby:settings", { settings: { rounds: 9 } });
    assert.equal(denied.error.code, "HOST_ONLY");
    assert.equal((await emit(host.socket, "lobby:settings", { settings: change })).ok, true);
    await until(() => guest.seen.lobby?.settings.turnSeconds === change.turnSeconds && guest.seen.lobby.settings.rounds !== 9
      && Object.keys(change).every((key) => JSON.stringify(guest.seen.lobby.settings[key]) === JSON.stringify(change[key])), "o convidado vê a mudança");

    const late = await person();
    const joined = await emit(late.socket, "room:join", { roomCode: code });
    for (const key of Object.keys(change)) assert.deepEqual(joined.data.room.settings[key], change[key], "quem entra depois: " + key);

    await start([host, guest, late]);
    await until(() => people.concat(late).every(({ seen }) => seen.game), "todos recebem a partida");
    for (const { seen } of people.concat(late)) {
      const state = seen.game.state;
      if (gameSlug === "stop") {
        assert.deepEqual([state.minAnswers, state.roundSeconds, state.categories], [2, 120, change.categories]);
      } else {
        assert.equal(state.difficulty, change.difficulty);
        assert.equal(state.turnSeconds, change.turnSeconds);
      }
    }
    assert.equal((await emit(host.socket, "lobby:settings", { settings: change })).error.code, "MATCH_IN_PROGRESS");
  });
}

test("valor inválido não entra na configuração da sala", async () => {
  const { host } = await table("memoria", 0, { pairs: 500, difficulty: "IMPOSSIVEL", seatsMax: 8, turnSeconds: "abc", lixo: 1 });
  await emit(host.socket, "lobby:settings", { settings: { pairs: 7.9, outro: "x" } });
  const { settings, maxPlayers } = host.seen.lobby;
  assert.deepEqual(settings, { allowSpectators: true, seatsMax: 6, pairs: 7, difficulty: "FACIL", turnSeconds: 30, rounds: 1 });
  assert.equal(maxPlayers, 6, "a Memória vai até 6 pessoas");

  await emit(host.socket, "lobby:settings", { settings: { difficulty: "DIFICIL", pairs: 10 } });
  await emit(host.socket, "lobby:settings", { settings: { difficulty: "X", pairs: null } });
  assert.deepEqual([host.seen.lobby.settings.difficulty, host.seen.lobby.settings.pairs], ["DIFICIL", 10], "fica o que a sala tinha");
});

test("nomes que o JavaScript já usa não viram categoria: antes, derrubavam o servidor", async () => {
  const { host } = await table("stop", 0, { categories: ["Nome", "constructor", "__proto__", "toString", "Cor"] });
  await emit(host.socket, "lobby:settings", { settings: { rounds: 1 } });
  assert.deepEqual(host.seen.lobby.settings.categories, ["Nome", "Cor"]);
});

test("resposta que não é função não derruba o servidor", async () => {
  const { host } = await table("forca", 0);
  for (const event of ["time:sync", "lobby:ready", "game:action", "room:leave"]) host.socket.emit(event, {}, "x", 1);
  await wait(200);
  assert.equal((await emit(host.socket, "time:sync", {})).ok, true);
});

test("desligar espectadores avisa e tira quem estava assistindo", async () => {
  const { code, host } = await table("forca", 1);
  const viewer = await person();
  await emit(viewer.socket, "room:join", { roomCode: code, asSpectator: true });
  await emit(host.socket, "lobby:settings", { settings: { allowSpectators: false } });
  await until(() => viewer.seen.closed?.reason === "SPECTATORS_DISABLED", "o espectador é avisado");
  assert.equal((await emit(viewer.socket, "room:sit")).error.code, "ROOM_NOT_FOUND");
});

test("quem entra numa sala vazia vira anfitrião", async () => {
  const { code, host } = await table("forca", 0);
  await emit(host.socket, "room:leave");
  const heir = await person();
  assert.equal((await emit(heir.socket, "room:join", { roomCode: code })).data.room.hostId, heir.id);
});

test("quem sai enquanto a partida é criada não deixa o outro num treino sem aviso", async () => {
  const { host, people } = await table("forca", 1);
  for (const { socket } of people) await emit(socket, "lobby:ready", { ready: true });
  const { rooms } = await import("../src/realtime/rooms/RoomManager");
  const { matchService } = await import("../src/services/match.service");
  const room = rooms.roomOf(host.id)!;
  const lobbies: any[] = [];
  const emitted = (event: string, data: any) => void (event === "lobby:updated" && lobbies.push(data));
  const io = { to: () => ({ emit: emitted }), in: () => ({ socketsLeave() {} }) } as any;
  const starting = matchService.start(io, room);
  rooms.leave(io, people[1].id);
  await assert.rejects(starting, { code: "SOLO_CONFIRM" });
  assert.deepEqual([room.phase, room.starting, room.match], ["LOBBY", false, null]);
  assert.equal(lobbies.at(-1).canStart, true, "o botão de iniciar volta a funcionar");
});

test("quem saiu ou recarregou no meio volta ao próprio lugar, com os pontos", async () => {
  const { code, host, people } = await table("memoria", 1, { pairs: 6, allowSpectators: false });
  await start(people);
  await until(() => host.seen.game, "começou");
  const { rooms } = await import("../src/realtime/rooms/RoomManager");
  const state = rooms.roomOf(host.id)!.match!.state as any;
  for (const cardId of [0, state.faces.lastIndexOf(state.faces[0])]) await act(host, { type: "flipCard", cardId });
  await until(() => host.seen.game.state.pairsBy[host.id] === 1, "par");

  // O anfitrião recarrega a página e, nesse instante, o outro sai: a partida espera.
  host.socket.disconnect();
  await wait(100);
  await emit(people[1].socket, "room:leave");
  const back = { ...host, ...track(await app.socket(host.cookie)) };
  assert.equal((await emit(back.socket, "room:join", { roomCode: code })).data.role, "player");
  await until(() => back.seen.game?.state.pairsBy[host.id] === 1, "a partida continua, com o par");
  assert.equal((await emit(people[1].socket, "room:join", { roomCode: code })).data.role, "player", "quem saiu volta a jogar");
  const stranger = await person();
  assert.equal((await emit(stranger.socket, "room:join", { roomCode: code })).error.code, "MATCH_IN_PROGRESS");
});

test("quem está sem conexão não é posto à mesa pelo anfitrião", async () => {
  const { code, host } = await table("forca", 1);
  const viewer = await person();
  await emit(viewer.socket, "room:join", { roomCode: code, asSpectator: true });
  viewer.socket.disconnect();
  await wait(150);
  assert.equal((await emit(host.socket, "lobby:promote", { userId: viewer.id })).error.code, "NOT_CONNECTED");
});

test("clicar duas vezes em iniciar cria uma partida só", async () => {
  const { code, host, people } = await table("forca", 1);
  for (const { socket } of people) await emit(socket, "lobby:ready", { ready: true });
  await wait(600);
  const replies = await Promise.all([emit(host.socket, "game:start"), emit(host.socket, "game:start")]);
  assert.equal(replies.filter((reply) => reply.ok).length, 1);
  assert.equal(await app.prisma.match.count({ where: { roomCode: code } }), 1);
});

test("quem estava fora no começo da rodada volta para a fila da vez", async () => {
  const { code, host, people } = await table("forca", 2);
  await emit(host.socket, "lobby:ready", { ready: true });
  await emit(people[1].socket, "lobby:ready", { ready: true });
  people[2].socket.disconnect();
  await until(() => host.seen.lobby.canStart, "quem caiu não impede o início");
  assert.equal((await emit(host.socket, "game:start")).ok, true);
  const back = { ...people[2], ...track(await app.socket(people[2].cookie)) };
  assert.equal((await emit(back.socket, "room:join", { roomCode: code })).data.role, "player");
  await until(() => host.seen.game?.state.correctBy[back.id] === 0, "quem volta entra na rodada");
});

test("sair com cartas viradas não dá o par a quem joga depois, e voltar não apaga os pares", async () => {
  const { host, people } = await table("memoria", 1, { pairs: 6 });
  await start(people);
  await until(() => host.seen.game, "começou");
  const { rooms } = await import("../src/realtime/rooms/RoomManager");
  const state = rooms.roomOf(host.id)!.match!.state as any;
  const pairOf = (skip: number) => {
    const first = state.faces.findIndex((_f: string, i: number) => !state.found[i] && i !== skip);
    return [first, state.faces.lastIndexOf(state.faces[first])];
  };
  for (const cardId of pairOf(-1)) assert.equal((await act(host, { type: "flipCard", cardId })).ok, true);
  await until(() => host.seen.game.state.pairsBy[host.id] === 1, "primeiro par");
  for (const cardId of pairOf(-1)) assert.equal((await act(host, { type: "flipCard", cardId })).ok, true);
  await emit(host.socket, "room:watch");
  await wait(1200);
  assert.equal(people[1].seen.game.state.pairsBy[people[1].id], 0, "o par era de quem saiu");
  assert.deepEqual(people[1].seen.game.state.flipped, []);
  await emit(host.socket, "room:sit");
  await until(() => host.seen.game.state.turnUserId === people[1].id && host.seen.lobby.players.length === 2, "sentou de novo");
  assert.equal(host.seen.game.state.pairsBy[host.id], 2, "os dois pares que tinha virado");
});

test("sem oponente, iniciar pede confirmação; confirmado, começa mesmo sem 'Estou pronto'", async () => {
  for (const gameSlug of Object.keys(CHANGES)) {
    const { host } = await table(gameSlug, 0);
    assert.equal((await emit(host.socket, "game:start")).error.code, "SOLO_CONFIRM", gameSlug);
    assert.equal(host.seen.lobby.phase, "LOBBY");
    assert.equal((await emit(host.socket, "game:start", { solo: true })).ok, true, gameSlug);
    await until(() => host.seen.game?.practice === true, gameSlug + " começa como treino");
  }
});

test("revanche sem oponente também pede confirmação, e quem saiu mantém nome e pontos", async () => {
  const { host, people } = await table("stop", 1, { minAnswers: 0 });
  await start(people);
  await emit(people[1].socket, "room:leave");
  assert.equal((await emit(host.socket, "match:end")).ok, true);
  await until(() => host.seen.ended.length === 1, "acabou");
  await wait(1200);
  assert.equal(host.seen.ended[0].practice, false, "começou com dois: não é treino");
  assert.ok(host.seen.ended[0].standings.every((row: any) => row.name.startsWith("Pessoa")));
  assert.equal((await emit(host.socket, "match:restart")).error.code, "SOLO_CONFIRM");
  assert.equal((await emit(host.socket, "match:restart", { solo: true })).ok, true);
  await wait(600);
  assert.equal((await emit(host.socket, "match:restart", { solo: true })).error.code, "MATCH_IN_PROGRESS");
});

test("treino do começo ao fim nos três jogos, sem valer ranking nem medalha", async () => {
  const { rooms } = await import("../src/realtime/rooms/RoomManager");
  const play: Record<string, (host: Awaited<ReturnType<typeof person>>, state: any) => Promise<void>> = {
    async forca(host, state) {
      assert.equal((await act(host, { type: "guessWord", word: "x".repeat(state.word.length) })).ok, true);
      assert.equal(host.seen.game.state.turnUserId, host.id, "a vez volta para quem treina");
      assert.equal((await act(host, { type: "guessWord", word: state.display })).ok, true);
    },
    async stop(host) {
      assert.equal((await act(host, { type: "callStop", answers: { Nome: "Ana", Cor: "Azul" } })).ok, true);
      assert.equal((await act(host, { type: "reviewDone" })).ok, true);
    },
    async memoria(host, state) {
      for (let n = 1; n <= 6; n += 1) {
        const first = state.found.indexOf(false);
        await act(host, { type: "flipCard", cardId: first });
        await act(host, { type: "flipCard", cardId: state.faces.lastIndexOf(state.faces[first]) });
        await until(() => host.seen.game.state.pairsFound === n, "par " + n);
      }
    },
  };
  await Promise.all(Object.keys(play).map(async (gameSlug) => {
    const { host } = await table(gameSlug, 0, { rounds: 1, pairs: 6, minAnswers: 1, categories: ["Nome", "Cor"] });
    const { matchId } = (await emit(host.socket, "game:start", { solo: true })).data;
    await play[gameSlug](host, rooms.roomOf(host.id)!.match!.state);
    await until(() => host.seen.ended.length > 0, gameSlug + " termina", 15_000);
    const [end] = host.seen.ended;
    assert.equal(end.practice, true);
    assert.deepEqual([end.standings[0].isWinner, end.achievements], [false, []]);
    assert.ok(end.standings[0].score > 0);
    assert.equal((await app.prisma.match.findUniqueOrThrow({ where: { id: matchId } })).status, "PRACTICE");
    const ranking = (await app.get("/ranking", host.cookie)).body.data;
    assert.ok(!JSON.stringify(ranking).includes(host.id), "treino não entra no ranking");
    await until(() => host.seen.lobby.phase === "LOBBY", "volta ao lobby");
  }));
});

test("treino continua treino se alguém senta no fim, e o ausente não vira oponente", async () => {
  const { code, host, people } = await table("forca", 1, { rounds: 1 });
  people[1].socket.disconnect();
  await until(() => host.seen.lobby.players.some((seat: any) => !seat.connected), "caiu");
  const { matchId } = (await emit(host.socket, "game:start", { solo: true })).data;
  // Recarregar a página faz a mesa contar a presença de novo.
  const again = { ...host, ...track(await app.socket(host.cookie)) };
  await emit(again.socket, "room:join", { roomCode: code });
  const viewer = await person();
  await emit(viewer.socket, "room:join", { roomCode: code });

  const { rooms } = await import("../src/realtime/rooms/RoomManager");
  const state = rooms.roomOf(host.id)!.match!.state as any;
  assert.equal((await act(again, { type: "guessWord", word: state.display })).ok, true);
  await until(() => again.seen.rounds.length === 1, "rodada contada");
  assert.equal((await emit(viewer.socket, "room:sit")).ok, true);
  // Encerrar na tela de resultado não anula o que já foi decidido.
  assert.equal((await emit(again.socket, "match:end")).ok, true);
  await until(() => again.seen.ended.length === 1, "acabou");

  const [end] = again.seen.ended;
  assert.deepEqual([end.practice, end.aborted, end.achievements], [true, false, []]);
  assert.deepEqual(end.standings.map((row: any) => [row.userId, row.isWinner]), [[host.id, false]]);
  assert.equal((await app.prisma.match.findUniqueOrThrow({ where: { id: matchId } })).status, "PRACTICE");
});

test("com espectadores desativados, quem é convidado durante o treino senta e joga", async () => {
  const { code, host } = await table("forca", 0, { allowSpectators: false });
  await emit(host.socket, "game:start", { solo: true });
  const guest = await person();
  assert.equal((await emit(guest.socket, "room:join", { roomCode: code })).data.role, "player");
  await until(() => host.seen.game.state.correctBy[guest.id] === 0, "entra na rodada");
  assert.equal(host.seen.game.practice, true, "e a partida continua treino");
});

test("quem é expulso no meio da partida só volta à mesa se o anfitrião chamar", async () => {
  for (const allowSpectators of [true, false]) {
    const { code, host, people } = await table("forca", 2, { allowSpectators });
    await start(people);
    const out = people[1];
    assert.equal((await emit(host.socket, "lobby:kick", { userId: out.id })).ok, true);
    const back = await emit(out.socket, "room:join", { roomCode: code });
    if (!allowSpectators) {
      assert.equal(back.error.code, "MATCH_IN_PROGRESS");
      continue;
    }
    assert.equal(back.data.role, "spectator");
    assert.equal((await emit(out.socket, "room:sit")).error.code, "OUT_OF_MATCH");
    await wait(600);
    assert.equal((await emit(host.socket, "lobby:promote", { userId: out.id })).ok, true);
    await wait(1500);
    assert.equal((await emit(out.socket, "room:watch")).ok, true);
    assert.equal((await emit(out.socket, "room:sit")).ok, true, "depois de chamado, senta normalmente");
  }
});

test("encerrar duas vezes ao mesmo tempo termina a partida uma vez só", async () => {
  const { host, people } = await table("forca", 1);
  await start(people);
  await wait(600);
  await Promise.all([emit(host.socket, "match:end"), emit(host.socket, "match:end")]);
  await wait(100);
  assert.equal(host.seen.ended.length, 1);
});

test("abrir a sala em outra aba avisa a aba antiga, e fechá-la não derruba o jogador", async () => {
  const { code, host } = await table("forca", 0);
  const other = track(await app.socket(host.cookie));
  await emit(other.socket, "room:join", { roomCode: code });
  await until(() => host.seen.closed?.reason === "OTHER_TAB", "a aba antiga é avisada");
  assert.equal((await emit(host.socket, "lobby:ready", { ready: true })).error.code, "OTHER_TAB", "a antiga não manda mais");
  host.socket.disconnect();
  await wait(150);
  assert.equal(other.seen.lobby.players[0].connected, true);
});

/** Encerra a partida como se a última rodada tivesse acabado com estes pontos. */
async function finishWith(people: Awaited<ReturnType<typeof person>>[], scores: number[]) {
  const [host] = people;
  const matchId = await start(people);
  const { rooms } = await import("../src/realtime/rooms/RoomManager");
  const match = rooms.roomOf(host.id)!.match!;
  people.forEach(({ id }, index) => { match.totals[id] = scores[index]; });
  match.decided = true;
  const count = host.seen.ended.length;
  assert.equal((await emit(host.socket, "match:end")).ok, true);
  await until(() => host.seen.ended.length > count, "acabou");
  await wait(1500); // O limite de pedidos por conexão vale também para o teste.
  return { matchId, end: host.seen.ended[count] };
}

test("empate na maior pontuação: vitória, colocação e medalhas são de todos os que empataram", async () => {
  const { people } = await table("forca", 2);
  const [a, b, c] = people;
  for (let i = 0; i < 2; i += 1) await finishWith(people, [20, 20, 10]);
  const { end } = await finishWith(people, [20, 20, 10]);
  const rows = Object.fromEntries(end.standings.map((row: any) => [row.userId, [row.placement, row.isWinner]]));
  assert.deepEqual(rows, { [a.id]: [1, true], [b.id]: [1, true], [c.id]: [3, false] });
  assert.ok([a.id, b.id].includes(end.mvpUserId));
  const medals = end.achievements.map((entry: any) => [entry.userId, entry.name]);
  assert.deepEqual(medals.sort(), [[a.id, "Tricampeão"], [b.id, "Tricampeão"]].sort());
  for (const { cookie } of [a, b]) {
    const { achievements } = (await app.get("/me/achievements", cookie)).body.data;
    assert.deepEqual(achievements.map((row: any) => row.achievement.slug).sort(), ["primeira-vitoria", "tricampeao"]);
    const { history } = (await app.get("/me/history", cookie)).body.data;
    assert.deepEqual([history[0].placement, history[0].isWinner, history[0].winners], [1, true, 2]);
  }
  // Mesmas vitórias e mesmos pontos: a posição no ranking também é a mesma.
  const mine = (await Promise.all([a, b, c].map(({ cookie }) => app.get("/me/ranking", cookie)))).map((reply) => reply.body.data.mine);
  assert.deepEqual(mine.map((row) => row.wins), [3, 3, 0]);
  assert.equal(mine[0].position, mine[1].position);
  assert.ok(mine[2].position >= mine[0].position + 2);
});

test("todos com zero ponto: ninguém vence nem ganha medalha de vitória", async () => {
  const { people } = await table("forca", 1);
  const { matchId, end } = await finishWith(people, [0, 0]);
  assert.deepEqual(end.standings.map((row: any) => [row.placement, row.isWinner]), [[1, false], [1, false]]);
  assert.deepEqual([end.mvpUserId, end.achievements], [null, []]);
  assert.equal(await app.prisma.matchPlayer.count({ where: { matchId, isWinner: true } }), 0);
  const { history } = (await app.get("/me/history", people[0].cookie)).body.data;
  assert.equal(history[0].winners, 0);
});

test("só o anfitrião encerra a rodada, e o pedido é recusado quando ela já foi contada", async () => {
  const { host, people } = await table("forca", 1, { rounds: 2 });
  await start(people);
  assert.equal((await emit(people[1].socket, "round:forceEnd", { roundIndex: 1 })).error.code, "HOST_ONLY");
  assert.equal((await emit(host.socket, "round:forceEnd", { roundIndex: 1 })).ok, true);
  await until(() => host.seen.rounds.length === 1, "rodada encerrada");
  const { version, totals } = host.seen.game;
  await wait(600);
  assert.equal((await emit(host.socket, "round:forceEnd", { roundIndex: 1 })).error?.code, "ROUND_OVER");
  await wait(100);
  assert.equal(host.seen.rounds.length, 1);
  assert.deepEqual([host.seen.game.version, host.seen.game.totals], [version, totals]);
});

test("no Stop, encerrar a rodada abre a revisão; encerrar de novo conta os pontos", async () => {
  const { host, people } = await table("stop", 1);
  await start(people);
  assert.equal((await emit(host.socket, "round:forceEnd", { roundIndex: 1, phase: "ANSWERING" })).ok, true);
  await until(() => host.seen.game.state.phase === "REVIEW", "revisão");
  assert.equal(host.seen.rounds.length, 0);
  await wait(600);
  assert.equal((await emit(host.socket, "round:forceEnd", { roundIndex: 1, phase: "REVIEW" })).ok, true);
  await until(() => host.seen.rounds.length === 1, "rodada contada");
});

test("encerrar a rodada vale para o que o anfitrião via: um STOP no caminho não acaba com a revisão", async () => {
  const { host, people } = await table("stop", 1, { minAnswers: 0 });
  await start(people);
  assert.equal((await act(people[1], { type: "callStop" })).ok, true);
  assert.equal((await emit(host.socket, "round:forceEnd", { roundIndex: 1, phase: "ANSWERING" })).error?.code, "ROUND_OVER");
  await wait(600);
  assert.equal((await emit(host.socket, "round:forceEnd", { roundIndex: 2, phase: "REVIEW" })).error?.code, "ROUND_OVER");
  assert.equal(host.seen.rounds.length, 0);
  assert.deepEqual([host.seen.game.state.phase, host.seen.game.state.finished], ["REVIEW", false]);
});

test("a mesa da Memória nunca passa de 6 lugares", async () => {
  const { code, host } = await table("memoria", 5, { seatsMax: 8 });
  await emit(host.socket, "lobby:settings", { settings: { seatsMax: 8 } });
  const seventh = await person();
  assert.equal((await emit(seventh.socket, "room:join", { roomCode: code })).data.role, "spectator");
  assert.equal((await emit(seventh.socket, "room:sit")).error.code, "ROOM_FULL");
  assert.equal((await emit(host.socket, "lobby:promote", { userId: seventh.id })).ok, false);
  await until(() => host.seen.lobby.spectators.length === 1, "assistindo");
  assert.deepEqual([host.seen.lobby.players.length, host.seen.lobby.settings.seatsMax], [6, 6]);
});
