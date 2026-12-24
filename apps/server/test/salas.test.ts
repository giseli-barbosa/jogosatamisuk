import { after, before, test } from "node:test";
import assert from "node:assert/strict";
import { emit, once, startServer } from "./helpers";

let app: Awaited<ReturnType<typeof startServer>>;
before(async () => { app = await startServer(); });
after(() => app.stop());

async function openRoom(hostName: string, settings = {}) {
  const host = await app.account(hostName);
  const socket = await app.socket(host.cookie);
  const created = await emit(socket, "room:create", { gameSlug: "stop", settings });
  assert.equal(created.ok, true);
  return { host, socket, code: created.data.room.code as string };
}

test("o link de convite mostra a sala sem login", async () => {
  const { code } = await openRoom("Lia");
  const preview = await app.get("/rooms/" + code.toLowerCase());
  assert.deepEqual(preview.body.data.room, {
    code, gameSlug: "stop", phase: "LOBBY", hostName: "Lia", players: 1, seatsMax: 8, allowSpectators: true,
  });
  assert.equal((await app.get("/rooms/ZZZZZZ")).body.error.code, "ROOM_NOT_FOUND");
});

test("quem se cadastra pelo convite entra na sala com o código", async () => {
  const { code } = await openRoom("Mia", { seatsMax: 2 });
  await assert.rejects(app.socket(""), /UNAUTHORIZED/);
  const guest = await app.socket((await app.account("Nico")).cookie);
  const joined = await emit(guest, "room:join", { roomCode: code });
  assert.equal(joined.data.role, "player");
  assert.equal(joined.data.room.players.length, 2);

  const third = await app.socket((await app.account("Olga")).cookie);
  assert.equal((await emit(third, "room:join", { roomCode: code })).data.role, "spectator", "mesa cheia: assiste");
  assert.equal((await emit(third, "room:sit")).error.code, "ROOM_FULL");
});

test("espectador entra só para assistir, senta no meio e fica no registro da partida", async () => {
  const { host, socket, code } = await openRoom("Pia");
  const player = await app.socket((await app.account("Quim")).cookie);
  const viewer = await app.account("Rita");
  const viewerSocket = await app.socket(viewer.cookie);
  await emit(player, "room:join", { roomCode: code });
  const watching = await emit(viewerSocket, "room:join", { roomCode: code, asSpectator: true });
  assert.equal(watching.data.role, "spectator");
  assert.equal(watching.data.room.players.length, 2, "havia vaga e mesmo assim só assiste");

  await emit(socket, "lobby:ready", { ready: true });
  await emit(player, "lobby:ready", { ready: true });
  const started = await emit(socket, "game:start");
  assert.equal(started.ok, true);
  const denied = await emit(viewerSocket, "game:action", { action: { type: "callStop" } });
  assert.equal(denied.error.code, "NOT_SEATED");
  assert.equal((await emit(viewerSocket, "room:sit")).ok, true);

  assert.equal((await emit(socket, "match:end")).ok, true);
  const match = await app.prisma.match.findUniqueOrThrow({
    where: { id: started.data.matchId },
    include: { players: true },
  });
  assert.equal(match.status, "ABORTED");
  assert.equal(match.players.length, 3);
  assert.ok(match.players.some((row) => row.userId === viewer.id));
  assert.equal(match.hostId, host.id);
});

test("trocar o nome aparece na sala sem reconectar", async () => {
  const { host, socket } = await openRoom("Sara");
  const updated = once(socket, "lobby:updated");
  await app.post("/me/profile", { displayName: "Sarita" }, host.cookie);
  assert.equal((await updated).players[0].displayName, "Sarita");
});
