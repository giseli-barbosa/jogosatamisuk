// apps/web/src/app/(app)/sala/[codigo]/page.tsx
"use client";

import { use, useCallback, useEffect, useMemo, useRef, useState, type CSSProperties } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { getSocket } from "@/lib/socket";
import { getMe } from "@/lib/api";
import { copyText } from "@/lib/clipboard";
import { codeText } from "@/lib/messages";
import { useRoom } from "@/hooks/useRoom";
import { useRoomSettings } from "@/hooks/useRoomSettings";
import { describeRoom } from "@/lib/rules";
import SoloDialog from "@/components/lobby/SoloDialog";
import StartPanel from "@/components/lobby/StartPanel";
import PlayerSeatCard from "@/components/lobby/PlayerSeat";
import LobbySettings, { getRoomTheme } from "@/components/lobby/LobbySettings";
import ReactionBar from "@/components/lobby/ReactionBar";
import ReactionLayer from "@/components/reactions/ReactionLayer";
import { GAME_BOARDS } from "@/features/games/registry";
import { C2S, GAME_META, S2C, type Ack, type PublicUser } from "@jogos/shared";

interface GameView {
  matchId: string;
  gameSlug: string;
  roundIndex: number;
  version: number;
  state: any;
  totals?: Record<string, number>;
  /** Os pontos desta rodada já entraram em `totals`. */
  roundCounted?: boolean;
  /** Começou sem oponente: não vale para o ranking. */
  practice?: boolean;
}

interface RoundResultView {
  roundIndex: number;
  results: { userId: string; points: number }[];
  totals: { userId: string; score: number }[];
  nextRound: { index: number; startsAt: number } | null;
}

interface StandingsView {
  matchId: string;
  standings: { userId: string; score: number; placement: number; isWinner: boolean; name?: string }[];
  achievements: { userId: string; slug: string; name: string }[];
  mvpUserId: string | null;
  practice?: boolean;
  aborted?: boolean;
}

type StartEvent = typeof C2S.GAME_START | typeof C2S.MATCH_RESTART;

/** Espera as mudanças seguidas acabarem, para sair um aviso só. */
const RULE_NOTICE_MS = 700;

const headerButton =
  "rounded-full border border-[color:var(--color-brass-500)]/50 px-4 py-1.5 text-sm font-semibold text-[color:var(--color-paper)] transition hover:bg-[color:var(--color-felt-700)] focus-visible:outline focus-visible:outline-2 focus-visible:outline-[color:var(--color-brass-300)]";

export default function SalaPage({ params, searchParams }: {
  params: Promise<{ codigo: string }>;
  searchParams: Promise<{ assistir?: string }>;
}) {
  const { codigo } = use(params);
  const asSpectator = use(searchParams).assistir === "1";
  const code = codigo.toUpperCase();
  const router = useRouter();
  const roomRef = useRef<HTMLDivElement | null>(null);
  const versionRef = useRef<{ matchId: string; version: number }>({ matchId: "", version: 0 });
  const toastTimer = useRef<number | null>(null);

  const [me, setMe] = useState<string | null>(null);
  const [meLoaded, setMeLoaded] = useState(false);
  const [game, setGame] = useState<GameView | null>(null);
  const [roundResult, setRoundResult] = useState<RoundResultView | null>(null);
  const [standings, setStandings] = useState<StandingsView | null>(null);
  const [toast, setToast] = useState<{ text: string; err: boolean } | null>(null);

  const { room, canStart, connected, loading, error, closed, reactions, sendReaction, emit, actions } = useRoom(code, asSpectator);

  const showToast = useCallback((text: string, err: boolean) => {
    setToast({ text, err });
    if (toastTimer.current !== null) window.clearTimeout(toastTimer.current);
    toastTimer.current = window.setTimeout(() => setToast(null), 2600);
  }, []);

  const showFailure = useCallback(
    (ack: Ack<unknown>) => {
      if (!ack.ok) showToast(ack.error.message || codeText(ack.error.code), true);
    },
    [showToast]
  );
  const rules = useRoomSettings(room, emit, showFailure);

  useEffect(() => {
    let alive = true;
    getMe()
      .then((user: PublicUser | null) => {
        if (!alive) return;
        if (!user) {
          router.replace("/login");
          return;
        }
        setMe(user.id);
        setMeLoaded(true);
      })
      .catch(() => {
        if (alive) router.replace("/login");
      });
    return () => {
      alive = false;
    };
  }, [router]);

  useEffect(() => {
    const socket = getSocket();
    const onState = (payload: GameView) => {
      const current = versionRef.current;
      if (payload.matchId === current.matchId && payload.version <= current.version) return;
      versionRef.current = { matchId: payload.matchId, version: payload.version };
      setGame(payload);
      // Alguém cair ou voltar reenvia a rodada encerrada: o placar dela continua na tela.
      if (payload.state?.finished !== true) setRoundResult(null);
      setStandings(null);
    };
    const onRound = (payload: RoundResultView) => {
      setRoundResult(payload);
    };
    const onMatch = (payload: StandingsView) => {
      setStandings(payload);
      setGame(null);
      setRoundResult(null);
      versionRef.current = { matchId: "", version: 0 };
    };
    socket.on(S2C.GAME_STARTED, onState);
    socket.on(S2C.GAME_STATE, onState);
    socket.on(S2C.ROUND_ENDED, onRound);
    socket.on(S2C.MATCH_ENDED, onMatch);
    return () => {
      socket.off(S2C.GAME_STARTED, onState);
      socket.off(S2C.GAME_STATE, onState);
      socket.off(S2C.ROUND_ENDED, onRound);
      socket.off(S2C.MATCH_ENDED, onMatch);
    };
  }, []);

  useEffect(() => {
    return () => {
      if (toastTimer.current !== null) window.clearTimeout(toastTimer.current);
    };
  }, []);

  // Quem estava sem conexão quando a partida acabou não recebeu o aviso: a fase da sala decide.
  const phase = room?.phase;
  useEffect(() => {
    if (!phase || phase === "PLAYING") return;
    setGame(null);
    setRoundResult(null);
  }, [phase]);

  // Os outros são avisados do que o anfitrião mudou.
  const announced = useRef<Record<string, string> | null>(null);
  const settings = room?.settings;
  const gameSlug = room?.gameSlug;
  const hostId = room?.hostId;
  useEffect(() => {
    if (!settings || !gameSlug) return;
    const list = describeRoom(gameSlug, settings);
    const values = Object.fromEntries(list.map((rule) => [rule.key, rule.value]));
    if (!announced.current || hostId === me) {
      announced.current = values;
      return;
    }
    const timer = window.setTimeout(() => {
      const before = announced.current ?? values;
      announced.current = values;
      const changed = list.filter((rule) => before[rule.key] !== rule.value);
      if (changed.length === 0) return;
      const news = changed.map((rule) => rule.label + ": " + rule.value).join(" · ");
      showToast((changed.length === 1 ? "Regra nova: " : "Regras novas: ") + news, false);
    }, RULE_NOTICE_MS);
    return () => window.clearTimeout(timer);
  }, [settings, gameSlug, hostId, me, showToast]);

  const [starting, setStarting] = useState(false);
  // `start` espera respostas do servidor, e a mesa pode mudar enquanto isso.
  const latestRoom = useRef(room);
  latestRoom.current = room;
  /** Lista de categorias digitada e ainda não aceita pela sala. */
  const unsaved = useRef(false);
  /** Início que espera a confirmação de treino, e quem estava à mesa quando o aviso abriu. */
  const [soloFor, setSoloFor] = useState<{ event: StartEvent; player?: string } | null>(null);
  const connectedPlayers = room ? room.players.filter((seat) => seat.connected) : [];
  const alone = connectedPlayers.length === 1;
  const hostAlone = alone && connectedPlayers[0].userId === hostId;
  // O aviso só vale enquanto houver uma pessoa à mesa e quem clicou ainda for o anfitrião.
  const soloOver = soloFor !== null && (!alone || hostId !== me);
  const newcomer = soloFor && connectedPlayers.length > 1
    ? connectedPlayers.find((seat) => seat.userId !== soloFor.player)?.displayName
    : undefined;
  useEffect(() => {
    if (!soloOver) return;
    setSoloFor(null);
    if (newcomer) showToast(newcomer + " está à mesa: já dá para jogar junto.", false);
  }, [soloOver, newcomer, showToast]);

  const winners = standings ? standings.standings.filter((entry) => entry.isWinner).length : 0;

  const theme = getRoomTheme(room ? room.themeId : "feltro");
  const themeStyle = useMemo(() => Object.assign({}, theme.vars) as unknown as CSSProperties, [theme]);

  const isHost = room !== null && room.hostId === me;
  const seated = room !== null && room.players.some((seat) => seat.userId === me);
  const isSpectator = room !== null && room.spectators.some((entry) => entry.userId === me);
  const freeSeats = room ? Math.max(0, room.settings.seatsMax - room.players.length) : 0;
  const Board = room ? GAME_BOARDS[room.gameSlug] : undefined;
  const turnUserId = game && game.state && !game.state.finished ? String(game.state.turnUserId ?? "") : "";
  const deadlineAt = game && game.state ? Number(game.state.deadlineAt ?? 0) : 0;
  const turnSeconds = game && game.state ? Number(game.state.turnSeconds ?? 30) : 30;

  const round = game
    ? {
        index: game.roundIndex,
        answering: game.state?.phase === "ANSWERING",
        over: game.roundCounted === true || game.state?.finished === true,
      }
    : null;

  const sendAction = useCallback(
    (action: Record<string, unknown>): Promise<Ack<unknown>> => emit("game:action", { action }),
    [emit]
  );

  function liveScore(userId: string, fallback: number): number {
    if (!game || !game.state) return fallback;
    const settled = roundResult?.totals.find((entry) => entry.userId === userId);
    if (settled) return settled.score;
    const base = game.totals && Number.isFinite(Number(game.totals[userId])) ? Number(game.totals[userId]) : fallback;
    if (game.roundCounted) return base;
    if (game.state.game === "memoria") {
      const pairs = Number(game.state.pairsBy && game.state.pairsBy[userId]) || 0;
      const bonus = Number(game.state.bonusBy && game.state.bonusBy[userId]) || 0;
      return base + pairs * 10 + bonus * 5;
    }
    if (game.state.game === "forca") {
      const correct = Number(game.state.correctBy && game.state.correctBy[userId]) || 0;
      return base + correct * 10;
    }
    return base;
  }

  /** Sem oponente, primeiro avisa que será um treino. O servidor confere de novo na hora de começar. */
  async function start(event: StartEvent, solo = false) {
    if (starting) return;
    // No celular, tocar no botão nem sempre tira o foco do campo, e é ao sair dele que as categorias são salvas.
    const field = document.getElementById("categories");
    if (field && document.activeElement === field) field.blur();
    if (unsaved.current) {
      setSoloFor(null);
      showToast("A lista de categorias não foi salva. Corrija antes de iniciar.", true);
      // Espera o aviso de treino fechar, porque ele prende o foco.
      window.setTimeout(() => field?.focus(), 0);
      return;
    }
    const askIfAlone = () => {
      const online = latestRoom.current?.players.filter((seat) => seat.connected) ?? [];
      if (online.length !== 1) return false;
      setSoloFor({ event, player: online[0].userId });
      return true;
    };
    if (!solo && askIfAlone()) return;
    setStarting(true);
    const saved = await rules.flush();
    const ack = saved ? await emit(event, solo ? { solo: true } : {}) : null;
    setStarting(false);
    if (ack && !ack.ok && ack.error.code === "SOLO_CONFIRM" && askIfAlone()) return;
    setSoloFor(null);
    if (ack) showFailure(ack);
  }

  // Quem acabou de treinar, e continua só na mesa, já sabe que não há oponente.
  const trainAgain =
    standings?.practice === true &&
    standings.standings.length === 1 &&
    room?.players.length === 1 &&
    room.players[0].userId === me &&
    standings.standings[0].userId === me;

  async function setReady(ready: boolean) {
    showFailure(await actions.ready(ready));
  }

  async function leaveRoom() {
    await actions.leave();
    router.push("/salao");
  }

  async function copyCode() {
    showToast((await copyText(code)) ? "Código " + code + " copiado." : "Código da sala: " + code, false);
  }

  async function copyLink(watch: boolean) {
    const url = window.location.origin + "/entrar/" + code + (watch ? "?assistir=1" : "");
    showToast((await copyText(url)) ? "Link copiado. É só colar na conversa." : url, false);
  }

  async function switchRoom() {
    await actions.leave();
    window.location.reload();
  }

  function nameOf(userId: string): string {
    if (!room) return "Jogador";
    const seat = room.players.find((entry) => entry.userId === userId);
    if (seat) return seat.displayName;
    const spectator = room.spectators.find((entry) => entry.userId === userId);
    if (spectator) return spectator.displayName;
    return "Jogador";
  }

  if (!meLoaded || loading) {
    return (
      <main className="mx-auto w-full max-w-5xl px-4 py-10">
        <div className="card-wood p-6 text-center" style={{ color: "var(--color-ink)" }}>
          <p className="font-display text-xl font-bold">Entrando na sala {code}</p>
          <p className="mt-2 text-sm opacity-70">Sincronizando com a mesa.</p>
        </div>
      </main>
    );
  }

  if (closed || error || !room) {
    const reason = closed ?? error ?? "ROOM_NOT_FOUND";
    return (
      <main className="mx-auto w-full max-w-5xl px-4 py-10">
        <div className="card-wood p-6 text-center" style={{ color: "var(--color-ink)" }}>
          <p className="font-display text-xl font-bold">Sala indisponível</p>
          <p className="mt-2 text-sm opacity-70">{codeText(reason)}</p>
          {reason === "OTHER_TAB" && (
            <button type="button" className="btn-felt mr-2 mt-5" onClick={() => window.location.reload()}>
              Jogar nesta aba
            </button>
          )}
          {reason === "ALREADY_IN_ROOM" && (
            <button type="button" className="btn-felt mr-2 mt-5" onClick={switchRoom}>
              Sair da outra e entrar nesta
            </button>
          )}
          <Link href="/salao" className="btn-felt mt-5 inline-block">
            Voltar ao salão
          </Link>
        </div>
      </main>
    );
  }

  return (
    <div ref={roomRef} data-theme={theme.id} style={themeStyle} className="min-h-dvh bg-[color:var(--color-felt-900)] pb-28">
      <div className="mx-auto w-full max-w-6xl px-4 py-6">
        <header className="flex flex-wrap items-center gap-3">
          <div className="min-w-0">
            <h1 className="font-display text-2xl font-bold text-[color:var(--color-paper)]">
              {GAME_META[room.gameSlug].name}
            </h1>
            <button
              type="button"
              onClick={copyCode}
              className="text-sm text-[color:var(--color-paper)] opacity-75 underline focus-visible:outline focus-visible:outline-2 focus-visible:outline-[color:var(--color-brass-300)]"
            >
              Código {room.code} (copiar)
            </button>
          </div>

          <span className="rounded-full border border-[color:var(--color-brass-500)]/40 px-3 py-1 text-xs font-semibold text-[color:var(--color-paper)]">
            {connected ? "ao vivo" : "reconectando"}
          </span>
          <span className="rounded-full border border-[color:var(--color-brass-500)]/40 px-3 py-1 text-xs font-semibold text-[color:var(--color-paper)]">
            {room.players.length}/{room.settings.seatsMax} à mesa
          </span>
          <span className="rounded-full border border-[color:var(--color-brass-500)]/40 px-3 py-1 text-xs font-semibold text-[color:var(--color-paper)]">
            {room.spectators.length} assistindo
          </span>
          <span className="rounded-full border border-[color:var(--color-brass-500)]/40 px-3 py-1 text-xs font-semibold text-[color:var(--color-paper)]">
            {theme.name}
          </span>

          <div className="flex flex-wrap gap-2 sm:ml-auto">
            <button
              type="button"
              onClick={() => copyLink(false)}
              className={headerButton + " bg-[color:var(--color-felt-700)]"}
            >
              Copiar convite
            </button>
            {room.settings.allowSpectators && (
              <button type="button" onClick={() => copyLink(true)} className={headerButton}>
                Convite para assistir
              </button>
            )}
            <button type="button" onClick={leaveRoom} className={headerButton}>
              Sair da sala
            </button>
          </div>
        </header>

        {isSpectator && (
          <div className="mt-4 flex flex-wrap items-center gap-3 rounded-2xl border border-[color:var(--color-brass-500)]/40 bg-[color:var(--color-felt-700)] px-4 py-3 text-sm text-[color:var(--color-paper)]">
            <span>
              <b>Modo espectador.</b> Você acompanha a mesa em tempo real e pode reagir, mas não joga.
            </span>
            <button
              type="button"
              disabled={freeSeats === 0}
              onClick={() => void actions.sit().then(showFailure)}
              className="ml-auto rounded-xl bg-[color:var(--color-brass-500)] px-4 py-2 text-sm font-bold text-[color:var(--color-on-brass,var(--color-ink))] disabled:opacity-50"
            >
              {freeSeats === 0 ? "Mesa cheia" : "Sentar à mesa"}
            </button>
          </div>
        )}

        <div className="mt-5 grid gap-5 lg:grid-cols-[minmax(0,1fr)_360px]">
          <div className="min-w-0 space-y-5">
            <section
              className="rounded-3xl border-8 border-[color:var(--color-wood-700)] p-2 sm:p-6"
              style={{
                background:
                  "radial-gradient(120% 90% at 50% 20%, var(--color-felt-500) 0%, var(--color-felt-700) 58%, var(--color-felt-900) 100%)",
              }}
              aria-label="Mesa de jogo"
            >
              {game && Board ? (
                <>
                  {game.practice && (
                    <p role="status" className="mb-3 rounded-xl bg-[color:var(--color-felt-900)]/50 px-3 py-1.5 text-center text-sm text-[color:var(--color-paper)]">
                      <b>Treino:</b> não conta para o ranking nem para as medalhas.
                      {isHost && room.spectators.length > 0 &&
                        " " + room.spectators.map((entry) => entry.displayName).join(", ") +
                          (room.spectators.length === 1 ? " está assistindo" : " estão assistindo") +
                          ": encerre o treino para começar uma partida valendo."}
                    </p>
                  )}
                  <Board state={game.state} me={me} send={sendAction} players={room.players} />
                </>
              ) : (
                <StartPanel
                  room={room}
                  me={me}
                  canStart={canStart}
                  busy={starting}
                  onReady={setReady}
                  onStart={() => void start(C2S.GAME_START)}
                />
              )}
            </section>

            <section aria-label="Jogadores" className="grid gap-2 sm:grid-cols-2">
              {room.players.map((seat) => (
                <PlayerSeatCard
                  key={seat.userId}
                  seat={seat}
                  isHost={seat.userId === room.hostId}
                  isMe={seat.userId === me}
                  playing={room.phase === "PLAYING" || hostAlone}
                  isTurn={seat.userId === turnUserId}
                  deadlineAt={deadlineAt}
                  turnSeconds={turnSeconds}
                  liveScore={liveScore(seat.userId, seat.score)}
                  canKick={isHost}
                  onKick={(userId) => void actions.kick(userId).then(showFailure)}
                />
              ))}
              {room.players.length === 0 && (
                <p className="text-sm text-[color:var(--color-paper)] opacity-75">Ninguém sentado ainda.</p>
              )}
            </section>

            {roundResult && (
              <section className="card-wood p-4" style={{ color: "var(--color-ink)" }} aria-live="polite">
                <h2 className="font-display text-lg font-bold">Fim da rodada {roundResult.roundIndex}</h2>
                <ul className="mt-2 space-y-1 text-sm">
                  {roundResult.totals.map((entry) => (
                    <li key={entry.userId} className="flex justify-between">
                      <span>{nameOf(entry.userId)}</span>
                      <span className="font-bold">{entry.score} pts</span>
                    </li>
                  ))}
                </ul>
                <p className="mt-2 text-xs opacity-70">
                  {roundResult.nextRound ? "Próxima rodada em instantes." : "Encerrando a partida."}
                </p>
              </section>
            )}

            {standings && (
              <section className="card-wood p-4" style={{ color: "var(--color-ink)" }} aria-live="polite">
                <h2 className="font-display text-lg font-bold">
                  {standings.aborted ? "Partida encerrada antes do fim" : standings.practice ? "Resultado do treino" : "Resultado final"}
                </h2>
                {!standings.aborted && !standings.practice && winners !== 1 && (
                  <p className="mt-1 text-sm">
                    {winners === 0 ? "Ninguém pontuou: a partida ficou sem vencedor." : "Empate: " + winners + " pessoas dividem a vitória."}
                  </p>
                )}
                <ol className="mt-2 space-y-1 text-sm">
                  {standings.standings.map((entry) => (
                    <li key={entry.userId} className="flex justify-between">
                      <span>
                        {entry.placement}. {entry.name ?? nameOf(entry.userId)}
                        {entry.isWinner ? " (vencedor)" : ""}
                      </span>
                      <span className="font-bold">{entry.score} pts</span>
                    </li>
                  ))}
                </ol>
                {standings.achievements.length > 0 && (
                  <p className="mt-2 text-xs font-semibold">
                    Medalhas:{" "}
                    {standings.achievements
                      .map((entry) => {
                        const row = standings.standings.find((item) => item.userId === entry.userId);
                        return entry.name + " (" + (row?.name ?? nameOf(entry.userId)) + ")";
                      })
                      .join(", ")}
                  </p>
                )}
                <div className="mt-3 flex flex-wrap gap-2">
                  {isHost && (
                    <button
                      type="button"
                      disabled={starting}
                      onClick={() => void start(C2S.MATCH_RESTART, trainAgain)}
                      className="rounded-xl bg-[color:var(--color-felt-700)] px-4 py-2 text-sm font-semibold text-[color:var(--color-paper)]"
                    >
                      {trainAgain ? "Treinar de novo" : alone ? "Jogar de novo" : "Jogar revanche"}
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={() => setStandings(null)}
                    className="rounded-xl border border-[color:var(--color-wood-700)]/40 px-4 py-2 text-sm font-semibold"
                  >
                    Fechar resultado
                  </button>
                </div>
              </section>
            )}
          </div>

          <aside className="min-w-0">
            <LobbySettings room={room} round={round} me={me} rules={rules} unsaved={unsaved} onEmit={emit} onToast={showToast} />
          </aside>
        </div>
      </div>

      <div className="fixed bottom-4 left-1/2 z-50 -translate-x-1/2">
        <ReactionBar onSend={sendReaction} disabled={!connected} showHint />
      </div>

      <ReactionLayer items={reactions} />

      {soloFor && !soloOver && (
        <SoloDialog
          gameSlug={room.gameSlug}
          playerName={connectedPlayers.find((seat) => seat.userId !== me)?.displayName ?? null}
          awayNames={room.players.filter((seat) => !seat.connected).map((seat) => seat.displayName)}
          busy={starting}
          onConfirm={() => void start(soloFor.event, true)}
          onWait={() => setSoloFor(null)}
          onInvite={() => {
            setSoloFor(null);
            void copyLink(false);
          }}
        />
      )}

      {toast && (
        <div
          role={toast.err ? "alert" : "status"}
          className={
            "fixed left-1/2 top-24 z-[70] w-max max-w-[calc(100vw-2rem)] -translate-x-1/2 rounded-2xl px-4 py-2 text-sm font-semibold shadow-lg " +
            (toast.err
              ? "bg-[color:var(--color-brass-500)] text-[color:var(--color-on-brass,var(--color-ink))]"
              : "bg-[color:var(--color-felt-700)] text-[color:var(--color-paper)]")
          }
        >
          {toast.text}
        </div>
      )}
    </div>
  );
}