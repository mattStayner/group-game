import { useEffect, useMemo, useRef, useState, type CSSProperties } from "react";
import QRCode from "qrcode";
import { ConfirmDialog, HostDialog, HostMenu, useTileFit, type ConfirmPrompt } from "../components/HostChrome";
import { DanceMusic } from "../components/DanceMusic";
import { DollNest } from "../components/DollNest";
import { Matryoshka } from "../components/Matryoshka";
import { PhaseCurtain } from "../components/PhaseCurtain";
import { HostBombTimer } from "../components/HostBombTimer";
import { AWARD_SHOWS, GAME_TITLE, PODIUM_PLACES, ROUND1_TIMER_SECONDS, ROUND2_GAMES, THANK_YOU_MESSAGE, round1HostBrief, round2HostDanceBrief, round2SelectBrief } from "../lib/content";
import { emulatorMode } from "../lib/firebase";
import {
  accuracyNames,
  awardShowAt,
  currentPictionaryIndex,
  currentRound2Game,
  nextAwardStep,
  pictionaryRoundCount,
  placeNames,
  podiumPlaces,
  round2GameReady,
  round2ScoringReady,
  round2WinnersMarked,
  rowValue,
  teamIdsOf,
  timerInPlay,
} from "../lib/game";
import {
  claimHostRoom,
  clearRound2Places,
  clearStuckHandshakes,
  connectedPlayers,
  createFreshRoom,
  describeError,
  endRoom,
  grantRound2Intel,
  markDanceDone,
  markPictionaryWinner,
  markRound2Misses,
  markRound2NextPlace,
  nextPhase,
  nextPictionaryRound,
  registeredPlayers,
  removeLobbyPlayer,
  setDancePlaying,
  startRound,
  toggleRound2WinnerTeam,
} from "../lib/rooms";
import { useRoom } from "../lib/useRoom";
import type { ConnectedPlayer, Room, RoomResults, Round2Game } from "../types";

const AWARD_STEP_KEY = "party.awardStep";

function phaseLabel(room: Room | null): string {
  const phase = room?.phase ?? "lobby";
  if (phase === "lobby") return "Lobby";
  if (phase === "round1") return "Spy Talk";
  if (phase === "round2") return room?.danceDone ? "Round 2 · Dance partners" : "Round 2 · Sasha dance";
  if (phase === "round3") return room?.huntOpen ? "Name the double agents" : "Round 3 · Group games";
  if (phase === "reveal") return "Reveal";
  if (phase === "vote") return "Vote";
  if (phase === "awards") return "Awards";
  return "Ended";
}

function nextStepLabel(room: Room): string {
  if (room.phase === "round1") return "Round 2 · Sasha dance";
  if (room.phase === "round2") return "Round 3 · Group games";
  if (room.phase === "round3") {
    if (room.huntOpen) return "the double agent reveal";
    return ROUND2_GAMES[(room.gameIndex ?? 0) + 1]?.title ?? "Name the double agents";
  }
  if (room.phase === "reveal") return "voting";
  if (room.phase === "vote") return "the awards";
  return "the next round";
}

function scoreButtonLabel(room: Room, game: Round2Game): string {
  if (game.scoring === "accuracy") return "Score the pictures";
  if (game.scoring === "places") return "Mark finish order";
  if (game.scoring === "winners") return "Pick the winning group";
  return room.round2?.[game.id]?.pictionaryRoundGranted ? "Go to the next drawing" : "Pick who guessed first";
}

function GroupBoard({ room, players }: { room: Room; players: ConnectedPlayer[] }) {
  const teams = Object.entries(room.teams ?? {});
  return (
    <div className="group-board" data-testid="group-board">
      {teams.map(([teamId, members], index) => {
        const group = players.filter((player) => members[player.uid]);
        return (
          <section key={teamId} className="group-card">
            <h2>Group {index + 1}</h2>
            <FittedDossiers players={group} max={96} />
          </section>
        );
      })}
    </div>
  );
}

function FittedDossiers({ players, max }: { players: ConnectedPlayer[]; max: number }) {
  const { ref, style } = useTileFit(players.length, max);
  if (players.length === 0) return <p className="muted">Waiting for agents to register.</p>;
  return (
    <div className="fit-grid" ref={ref} style={style}>
      <DossierGrid players={players} />
    </div>
  );
}

function DossierGrid({
  players,
  onRemove,
  busy = false,
}: {
  players: ConnectedPlayer[];
  onRemove?: (player: ConnectedPlayer) => void;
  busy?: boolean;
}) {
  if (players.length === 0) return <p className="muted">Waiting for agents to register.</p>;
  return (
    <ul className="dossier-grid" data-testid="player-list">
      {players.map((player) => (
        <li key={player.uid} className={player.connected ? "dossier" : "dossier offline"}>
          <img src={player.photo} alt="" />
          <p title={player.name}>{player.name}</p>
          {player.connected ? null : <span className="offline-label">Offline</span>}
          {onRemove ? (
            <button
              type="button"
              className="secondary"
              data-testid={`remove-${player.uid}`}
              aria-label={`Remove ${player.name}`}
              disabled={busy}
              onClick={() => onRemove(player)}
            >
              Remove
            </button>
          ) : null}
        </li>
      ))}
    </ul>
  );
}

function DoubleAgentReveal({ players }: { players: ConnectedPlayer[] }) {
  return (
    <ul className="doll-reveal" data-testid="double-reveal" style={{ "--n": Math.max(1, players.length) } as CSSProperties}>
      {players.map((player, index) => (
        <li key={player.uid} style={{ "--i": index } as CSSProperties}>
          <Matryoshka tone={index % 2 === 0 ? "crimson" : "ink"} photo={player.photo} />
          <p>{player.name}</p>
        </li>
      ))}
    </ul>
  );
}

function awardStepKey(code: string) {
  return `${AWARD_STEP_KEY}.${code}`;
}

function PodiumReveal({
  results,
  step,
}: {
  results?: RoomResults;
  step: number;
}) {
  const { beat, show } = awardShowAt(step);
  const rows = results?.[show.id] ?? [];
  const podium = podiumPlaces(rows);
  const revealed = PODIUM_PLACES.filter((item) => {
    if (beat < 1) return false;
    if (item.place === 3) return beat >= 1 && podium.third.length > 0;
    if (item.place === 2) return beat >= 2 && podium.second.length > 0;
    return beat >= 3 && podium.first.length > 0;
  });
  const winnersFor = (place: 1 | 2 | 3) =>
    place === 1 ? podium.first : place === 2 ? podium.second : podium.third;
  const hasAny = podium.first.length + podium.second.length + podium.third.length > 0;

  return (
    <div className="podium-reveal" data-testid="award-reveal">
      <p className="muted">
        Category {AWARD_SHOWS.findIndex((item) => item.id === show.id) + 1} of {AWARD_SHOWS.length}
      </p>
      {beat === 0 ? (
        <p className="dance-call">
          {hasAny ? "Choose Next from the menu to reveal third place, then second, then first." : "No winner for this category."}
        </p>
      ) : null}
      <div className="podium-row">
        {revealed.map((item) => (
          <section key={item.place} className={item.place === 1 ? "podium-place first" : "podium-place"}>
            <p className="place-label">
              <span aria-hidden="true">{item.emoji}</span> {item.label}
            </p>
            <WinnerList rows={winnersFor(item.place)} max={item.place === 1 ? 180 : 120} />
          </section>
        ))}
      </div>
    </div>
  );
}

function WinnerList({ rows, max }: { rows: ReturnType<typeof podiumPlaces>["first"]; max: number }) {
  const { ref, style } = useTileFit(rows.length, max, 2);
  return (
    <div className="fit-grid winner-fit" ref={ref} style={style}>
      <ul className="winner-list">
        {rows.map((row) => (
          <li key={row.uid}>
            <img src={row.photo} alt="" />
            <p className="winner-name" title={row.name}>{row.name}</p>
            <p className="muted">
              {"score" in row
                ? `${rowValue(row)} correct`
                : `${rowValue(row)} ${rowValue(row) === 1 ? "vote" : "votes"}`}
            </p>
          </li>
        ))}
      </ul>
    </div>
  );
}

export function HostPage() {
  const [code, setCode] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [copied, setCopied] = useState(false);
  const [qrUrl, setQrUrl] = useState<string | null>(null);
  const [awardStep, setAwardStep] = useState(0);
  const [musicPlaying, setMusicPlaying] = useState(false);
  const [menuOpen, setMenuOpen] = useState(false);
  const [panel, setPanel] = useState<"players" | "scoring" | null>(null);
  const [confirm, setConfirm] = useState<ConfirmPrompt | null>(null);
  const { room, error: roomError } = useRoom(code);
  const roomRef = useRef(room);
  useEffect(() => {
    roomRef.current = room;
  }, [room]);

  useEffect(() => {
    document.title = `Host · ${GAME_TITLE}`;
  }, []);

  useEffect(() => {
    let active = true;
    claimHostRoom()
      .then((roomCode) => {
        if (active) setCode(roomCode);
      })
      .catch((err: unknown) => {
        if (active) setError(describeError(err));
      });
    return () => {
      active = false;
    };
  }, []);

  const joinUrl = code ? `${window.location.origin}/play?room=${code}` : "";

  useEffect(() => {
    if (!joinUrl) return undefined;
    let active = true;
    QRCode.toDataURL(joinUrl, {
      margin: 1,
      width: 320,
      color: { dark: "#111417", light: "#f4efe6" },
    })
      .then((url) => {
        if (active) setQrUrl(url);
      })
      .catch(() => {
        if (active) setQrUrl(null);
      });
    return () => {
      active = false;
    };
  }, [joinUrl]);

  const players = registeredPlayers(room);
  const liveCount = connectedPlayers(room).length;
  const phase = room?.phase ?? "lobby";
  const game = room ? currentRound2Game(room) : null;
  const scoringOpen = phase === "round3" && Boolean(room && game && !room.huntOpen);
  const scoringReady = scoringOpen && Boolean(room && round2ScoringReady(room, game));
  const clockLive = scoringOpen && timerInPlay(room?.timer);
  const danceOpen = phase === "round2" && !room?.danceDone;

  // Phones cannot hear the TV's audio element, so the room tells their dolls when to dance.
  useEffect(() => {
    if (!code || !danceOpen) return;
    setDancePlaying(code, musicPlaying).catch((err: unknown) => {
      console.warn("Could not sync the dance music to phones.", err);
    });
  }, [code, danceOpen, musicPlaying]);

  useEffect(() => {
    if (!code) return;
    if (phase === "awards") {
      const stored = Number(sessionStorage.getItem(awardStepKey(code)) ?? "0");
      setAwardStep(Number.isFinite(stored) && stored >= 0 ? stored : 0);
      return;
    }
    setAwardStep(0);
    sessionStorage.removeItem(awardStepKey(code));
  }, [code, phase]);
  const doubles = useMemo(() => {
    if (!room?.reveal?.doubles) return [];
    return players.filter((player) => room.reveal?.doubles[player.uid]);
  }, [players, room?.reveal?.doubles]);

  useEffect(() => {
    setPanel(null);
    setConfirm(null);
  }, [code, phase, room?.gameIndex, room?.huntOpen]);

  useEffect(() => {
    if (!scoringReady) setPanel((current) => (current === "scoring" ? null : current));
  }, [scoringReady]);

  async function run(action: () => Promise<void>) {
    setBusy(true);
    setError(null);
    try {
      await action();
    } catch (err) {
      setError(describeError(err));
    } finally {
      setBusy(false);
    }
  }

  function confirmEnd() {
    if (!code) return;
    setConfirm({
      title: "End the game?",
      detail: "This ends the game for everyone.",
      label: "End game",
      run: () => run(() => endRoom(code)),
    });
  }

  async function copyLink() {
    try {
      await navigator.clipboard.writeText(joinUrl);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 1500);
    } catch {
      setCopied(false);
    }
  }

  function goNext() {
    if (!room || !code) return;
    if (phase === "awards") {
      const next = nextAwardStep(awardStep, room.results);
      if (next === null) {
        confirmEnd();
        return;
      }
      const advance = () => {
        setAwardStep(next);
        sessionStorage.setItem(awardStepKey(code), String(next));
      };
      const upcoming = awardShowAt(next);
      if (upcoming.categoryIndex === awardShowAt(awardStep).categoryIndex) {
        advance();
        return;
      }
      setConfirm({
        title: "Move to the next award?",
        detail: `This leaves ${awardShowAt(awardStep).show.title} and starts ${upcoming.show.title}.`,
        label: "Next award",
        run: advance,
      });
      return;
    }
    if (phase === "round3" && !room.huntOpen && game && !round2GameReady(room, game)) {
      setError(scoringReady ? "Mark the winners and send intel to start the next game." : "Finish the clock, then mark the winners.");
      return;
    }
    setError(null);
    setConfirm({
      title: "Move to the next round?",
      detail: `This ends ${scoringOpen && game ? game.title : phaseLabel(room)} and moves everyone to ${nextStepLabel(room)}.`,
      label: "Move on",
      run: () => run(() => nextPhase(code, roomRef.current ?? room)),
    });
  }

  return (
    <main className="shell host-shell">
      <header className="topbar">
        <p className="brand"><Matryoshka />{GAME_TITLE}</p>
        <p className="role">Host TV</p>
        {emulatorMode ? <p className="badge">Local emulator</p> : null}
        {code ? (
          <HostMenu open={menuOpen} onOpenChange={setMenuOpen}>
            {phase !== "lobby" ? (
              <button type="button" role="menuitem" data-testid="show-players" onClick={() => setPanel("players")}>
                Players ({players.length})
              </button>
            ) : null}
            {phase !== "lobby" ? <hr /> : null}
            {phase === "lobby" ? (
              <button
                type="button"
                role="menuitem"
                className="primary"
                data-testid="start"
                disabled={busy}
                onClick={() =>
                  setConfirm({
                    title: "Start the game?",
                    detail: "This closes the lobby and starts round 1.",
                    label: "Start game",
                    run: () => run(() => startRound(code)),
                  })
                }
              >
                Start game
              </button>
            ) : null}
            {phase === "round2" && !room?.danceDone ? (
              <button
                type="button"
                role="menuitem"
                className="primary"
                data-testid="dance-done"
                disabled={busy}
                onClick={() =>
                  setConfirm({
                    title: "End the dance?",
                    detail: "Players will start marking who they danced with.",
                    label: "Dance done",
                    run: () => run(() => markDanceDone(code)),
                  })
                }
              >
                Dance done
              </button>
            ) : phase !== "lobby" && phase !== "ended" ? (
              <button type="button" role="menuitem" className="primary" data-testid="next" disabled={busy} onClick={goNext}>
                Next
              </button>
            ) : null}
            {phase === "ended" ? (
              <button
                type="button"
                role="menuitem"
                className="primary"
                disabled={busy}
                onClick={() =>
                  setConfirm({
                    title: "Start a new room?",
                    detail: "This closes this room and makes a new code.",
                    label: "New room",
                    run: () => run(async () => setCode(await createFreshRoom())),
                  })
                }
              >
                New room
              </button>
            ) : null}
            {scoringReady ? (
              <button type="button" role="menuitem" data-testid="show-scoring" onClick={() => setPanel("scoring")}>
                Score groups
              </button>
            ) : null}
            {phase === "lobby" && players.length > 0 ? (
              <button type="button" role="menuitem" data-testid="manage-players" onClick={() => setPanel("players")}>
                Manage players
              </button>
            ) : null}
            {phase === "round1" ? (
              <button
                type="button"
                role="menuitem"
                data-testid="clear-handshakes"
                disabled={busy}
                onClick={() =>
                  setConfirm({
                    title: "Clear stuck conversations?",
                    detail: "If two phones freeze during a conversation, this lets those spies ask again. It resets every open conversation.",
                    label: "Clear",
                    run: () => run(() => clearStuckHandshakes(code)),
                  })
                }
              >
                Clear stuck conversations
              </button>
            ) : null}
            {phase !== "ended" ? (
              <button type="button" role="menuitem" data-testid="end" disabled={busy} onClick={confirmEnd}>
                End game
              </button>
            ) : null}
          </HostMenu>
        ) : null}
      </header>

      {error || roomError ? (
        <p className="banner" role="alert">{error || roomError}</p>
      ) : null}

      {!code ? <p className="status">Creating a room…</p> : null}

      {code ? (
        <>
          <PhaseCurtain phase={room?.phase} label={phaseLabel(room)} />
          <section key={phase} className={`panel stage tv-stage tv-${phase}`}>
            {phase === "lobby" ? (
              <div className="lobby-stage">
                <div className="lobby-join">
                  <p className="kicker">Room code</p>
                  <h1 className="room-code" data-testid="room-code">{code}</h1>
                  <p className="join-line">
                    Agents open{" "}
                    <a href={joinUrl}>{joinUrl.replace(/^https?:\/\//, "")}</a>
                  </p>
                  <div className="lobby-qr">
                    {qrUrl ? <img className="qr" src={qrUrl} alt={`QR code to join room ${code}`} /> : null}
                    <div>
                      <p className="phase" data-testid="host-phase">{phaseLabel(room)}</p>
                      <p className="prompt" data-testid="host-prompt">{room?.prompt}</p>
                      <button type="button" className="secondary" onClick={() => void copyLink()}>
                        {copied ? "Copied" : "Copy join link"}
                      </button>
                    </div>
                  </div>
                  <div className="lobby-art">
                    <div className="tv-art">
                      <DollNest />
                    </div>
                    <p className="stamp" lang="ru">Совершенно секретно</p>
                  </div>
                </div>
                <div className="lobby-players">
                  <div className="panel-head dossier-head">
                    <h2>Dossiers</h2>
                    <p className="muted">{liveCount} phones connected</p>
                    <p className="count" data-testid="player-count">{players.length}</p>
                  </div>
                  <FittedDossiers players={players} max={140} />
                </div>
              </div>
            ) : phase === "awards" ? (
              <>
                <p className="kicker" data-testid="host-phase">{phaseLabel(room)}</p>
                <h1 className="tv-prompt" data-testid="host-prompt">
                  {awardShowAt(awardStep).show.emoji} {awardShowAt(awardStep).show.title}
                </h1>
              </>
            ) : phase === "round1" ? (
              <>
                <p className="kicker" data-testid="host-phase">{phaseLabel(room)}</p>
                <p className="dance-call" data-testid="host-prompt">{round1HostBrief(room?.doubleCount ?? 1)}</p>
              </>
            ) : (
              <>
                <p className="kicker" data-testid="host-phase">{phaseLabel(room)}</p>
                <h1 className="tv-prompt" data-testid="host-prompt">{room?.prompt}</h1>
              </>
            )}

            {room?.doubleCount && !clockLive && phase !== "lobby" && phase !== "round1" && phase !== "reveal" && phase !== "awards" && phase !== "ended" ? (
              <p className="done-card" data-testid="double-count">
                {room.doubleCount === 1 ? "1 double agent is hiding" : `${room.doubleCount} double agents are hiding`}
              </p>
            ) : null}

            {phase === "round1" && code ? (
              <div className="tv-center">
                <HostBombTimer
                  code={code}
                  timer={room?.timer}
                  durationSeconds={ROUND1_TIMER_SECONDS}
                  silent
                />
              </div>
            ) : null}

            {phase === "round2" ? (
              <>
                <p className="dance-call">
                  {room?.danceDone ? round2SelectBrief() : round2HostDanceBrief()}
                </p>
                <div className="tv-art">
                  <DollNest dancing={!room?.danceDone} still={!room?.danceDone && !musicPlaying} className="tv-dance" />
                </div>
                {room?.danceDone ? null : <DanceMusic playing={musicPlaying} onPlayingChange={setMusicPlaying} />}
              </>
            ) : null}

            {phase === "round3" && !room?.huntOpen && game ? (
              <div className={clockLive ? "tv-game-head live" : "tv-game-head"}>
                <div className="clue-card">
                  <p>{game.rules}</p>
                  <p className="muted">
                    Game {(room?.gameIndex ?? 0) + 1} of {ROUND2_GAMES.length}
                    {game.scoring === "pictionary"
                      ? ` · drawing ${currentPictionaryIndex(room!, game) + 1} of ${pictionaryRoundCount(game)}`
                      : ""}
                  </p>
                </div>
                {game.timerSeconds && code ? (
                  <HostBombTimer code={code} timer={room?.timer} durationSeconds={game.timerSeconds} />
                ) : null}
              </div>
            ) : null}

            {phase === "reveal" ? (
              <div className="reveal-block">
                {(room?.reveal?.message ?? THANK_YOU_MESSAGE) !== room?.prompt ? (
                  <p className="thank-you">{room?.reveal?.message ?? THANK_YOU_MESSAGE}</p>
                ) : null}
                <h2>Double agents</h2>
                <DoubleAgentReveal players={doubles} />
              </div>
            ) : null}

            {phase === "awards" ? <PodiumReveal results={room?.results} step={awardStep} /> : null}

            {scoringReady && room && game && !round2GameReady(room, game) ? (
              <button
                type="button"
                className="score-call"
                data-testid="score-call"
                onClick={() => setPanel("scoring")}
              >
                {scoreButtonLabel(room, game)}
              </button>
            ) : null}

            {phase === "round3" && room?.teams && !room.huntOpen && !clockLive ? (
              <GroupBoard room={room} players={players} />
            ) : null}

            {(phase === "round3" && room?.huntOpen) || phase === "vote" || phase === "ended" ? (
              <div className="tv-art">
                <DollNest />
              </div>
            ) : null}
          </section>

          <HostDialog
            open={panel === "players"}
            title={`Dossiers · ${players.length}`}
            onClose={() => setPanel(null)}
            className="players-dialog"
            testId="players-dialog"
          >
            <p className="muted">{liveCount} phones connected</p>
            {phase === "lobby" ? (
              <p className="muted">Remove a dossier if someone registered twice or picked the wrong name.</p>
            ) : null}
            {error ? <p className="banner" role="alert">{error}</p> : null}
            <DossierGrid
              players={players}
              busy={busy}
              onRemove={
                phase === "lobby"
                  ? (player) =>
                      setConfirm({
                        title: `Remove ${player.name}?`,
                        detail: `This removes ${player.name} from the lobby.`,
                        label: "Remove",
                        run: () => run(() => removeLobbyPlayer(code, player.uid)),
                      })
                  : undefined
              }
            />
          </HostDialog>

          {scoringReady && room && game ? (
            <HostDialog
              open={panel === "scoring"}
              title={game.title}
              onClose={() => setPanel(null)}
              className="scoring-dialog"
              testId="scoring-dialog"
            >
              {error ? <p className="banner" role="alert">{error}</p> : null}
              <div className="host-game" data-testid="round2-controls">
                {game.scoring === "accuracy" ? (
                  teamIdsOf(room).map((teamId, index) => (
                    <div key={teamId} className="winner-pick">
                      <p>
                        Group {index + 1}
                        {typeof room.round2?.[game.id]?.misses?.[teamId] === "number"
                          ? ` · ${accuracyNames(room.round2[game.id].misses![teamId])} names`
                          : ""}
                      </p>
                      <div className="controls">
                        {[0, 1, 2, 3, 4, 5, 6].map((misses) => (
                          <button
                            key={misses}
                            type="button"
                            className={room.round2?.[game.id]?.misses?.[teamId] === misses ? undefined : "secondary"}
                            data-testid={`miss-${teamId}-${misses}`}
                            disabled={busy || Boolean(room.round2?.[game.id]?.granted)}
                            onClick={() => void run(() => markRound2Misses(code, teamId, misses))}
                          >
                            {misses === 0 ? "All right" : misses === 6 ? "6+ misses" : `${misses} miss${misses === 1 ? "" : "es"}`}
                          </button>
                        ))}
                      </div>
                    </div>
                  ))
                ) : null}
                {game.scoring === "places" ? (
                  <>
                    <p className="muted">Tap a group when they finish. Keep going until every group is done.</p>
                    <div className="controls">
                      {teamIdsOf(room).map((teamId, index) => {
                        const place = room.round2?.[game.id]?.places?.[teamId];
                        return (
                          <button
                            key={teamId}
                            type="button"
                            className={place ? undefined : "secondary"}
                            data-testid={`place-${teamId}`}
                            disabled={busy || Boolean(place) || Boolean(room.round2?.[game.id]?.granted)}
                            onClick={() => void run(() => markRound2NextPlace(code, teamId))}
                          >
                            {place ? `Group ${index + 1} · ${place} · ${placeNames(place)} names` : `Group ${index + 1} finished`}
                          </button>
                        );
                      })}
                    </div>
                    <button
                      type="button"
                      className="secondary"
                      disabled={busy || Boolean(room.round2?.[game.id]?.granted)}
                      onClick={() => void run(() => clearRound2Places(code))}
                    >
                      Reset finish order
                    </button>
                  </>
                ) : null}
                {game.scoring === "winners" ? (
                  <div className="controls">
                    {teamIdsOf(room).map((teamId, index) => (
                      <button
                        key={teamId}
                        type="button"
                        className={room.round2?.[game.id]?.winnerTeams?.[teamId] ? undefined : "secondary"}
                        data-testid={`win-group-${teamId}`}
                        disabled={busy || Boolean(room.round2?.[game.id]?.granted)}
                        onClick={() => void run(() => toggleRound2WinnerTeam(code, teamId))}
                      >
                        Group {index + 1} wins
                      </button>
                    ))}
                  </div>
                ) : null}
                {game.scoring === "pictionary" ? (
                  <>
                    <p className="muted">
                      Drawing {currentPictionaryIndex(room, game) + 1} of {pictionaryRoundCount(game)}. Drawers see the object on their phones.
                    </p>
                    <ul className="intel-list">
                      {teamIdsOf(room).map((teamId, index) => {
                        const uid = room.round2?.[game.id]?.pictionaryDrawers?.[teamId];
                        const drawer = players.find((player) => player.uid === uid);
                        return (
                          <li key={teamId}>
                            Group {index + 1} drawer: {drawer?.name ?? "Waiting"}
                          </li>
                        );
                      })}
                    </ul>
                    <div className="controls">
                      {teamIdsOf(room).map((teamId, index) => (
                        <button
                          key={teamId}
                          type="button"
                          className={room.round2?.[game.id]?.pictionaryWinner === teamId ? undefined : "secondary"}
                          data-testid={`pictionary-win-${teamId}`}
                          disabled={busy || Boolean(room.round2?.[game.id]?.pictionaryRoundGranted)}
                          onClick={() => void run(() => markPictionaryWinner(code, teamId))}
                        >
                          Group {index + 1} guessed first
                        </button>
                      ))}
                      <button
                        type="button"
                        className={room.round2?.[game.id]?.pictionaryWinner === "none" ? undefined : "secondary"}
                        data-testid="pictionary-none"
                        disabled={busy || Boolean(room.round2?.[game.id]?.pictionaryRoundGranted)}
                        onClick={() => void run(() => markPictionaryWinner(code, "none"))}
                      >
                        Nobody guessed
                      </button>
                    </div>
                    {room.round2?.[game.id]?.pictionaryRoundGranted
                    && currentPictionaryIndex(room, game) < pictionaryRoundCount(game) - 1 ? (
                      <button
                        type="button"
                        data-testid="next-drawing"
                        disabled={busy}
                        onClick={() =>
                          setConfirm({
                            title: "Move to the next drawing?",
                            detail: `This starts drawing ${currentPictionaryIndex(room, game) + 2} of ${pictionaryRoundCount(game)}.`,
                            label: "Next drawing",
                            run: () => run(() => nextPictionaryRound(code)),
                          })
                        }
                      >
                        Next drawing
                      </button>
                    ) : null}
                  </>
                ) : null}
                <button
                  type="button"
                  data-testid="grant-round2"
                  disabled={
                    busy
                    || Boolean(room.round2?.[game.id]?.granted)
                    || Boolean(game.scoring === "pictionary" && room.round2?.[game.id]?.pictionaryRoundGranted)
                    || !round2WinnersMarked(room, game)
                  }
                  onClick={() => void run(() => grantRound2Intel(code))}
                >
                  {room.round2?.[game.id]?.granted
                    || (game.scoring === "pictionary" && room.round2?.[game.id]?.pictionaryRoundGranted)
                    ? "Intel sent"
                    : game.scoring === "pictionary"
                      ? "Send drawing intel"
                      : "Send winner intel"}
                </button>
                {!round2GameReady(room, game) ? (
                  <p className="muted">
                    {game.scoring === "pictionary" && currentPictionaryIndex(room, game) < pictionaryRoundCount(game) - 1
                      ? "Send intel to start the next drawing."
                      : "Send intel to start the next game."}
                  </p>
                ) : null}
              </div>
            </HostDialog>
          ) : null}
        </>
      ) : null}
      <ConfirmDialog
        prompt={confirm}
        onCancel={() => setConfirm(null)}
        onConfirm={() => {
          const action = confirm?.run;
          setConfirm(null);
          if (action) void action();
        }}
      />
    </main>
  );
}
