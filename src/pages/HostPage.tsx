import { useEffect, useMemo, useRef, useState, type CSSProperties } from "react";
import QRCode from "qrcode";
import { ConfirmDialog, HostDialog, HostMenu, useNameFit, useTileFit, type ConfirmPrompt } from "../components/HostChrome";
import { DanceMusic } from "../components/DanceMusic";
import { DollNest } from "../components/DollNest";
import { MissionMusic } from "../components/MissionMusic";
import { Matryoshka } from "../components/Matryoshka";
import { PhaseCurtain } from "../components/PhaseCurtain";
import { HostBombTimer } from "../components/HostBombTimer";
import { PhotoSlideshow } from "../components/PhotoSlideshow";
import { AWARD_SHOWS, CANDY_MAX, GAME_TITLE, PHASE_PROMPTS, PICTURE_SLIDES, PODIUM_PLACES, ROUND1_TIMER_SECONDS, ROUND2_GAMES, THANK_YOU_MESSAGE, VOTE_CATEGORIES, missionBriefing, round1HostBrief, round2HostDanceBrief, round2SelectBrief } from "../lib/content";
import { emulatorMode } from "../lib/firebase";
import { stopCountdownBoom } from "../lib/bombAudio";
import { missionTracks } from "../lib/missionMusic";
import {
  accuracyNames,
  countMaxFor,
  countNames,
  autoAwardStep,
  awardShowAt,
  currentPictionaryIndex,
  currentRound2Game,
  nextAwardStep,
  pictionaryRoundCount,
  placeNames,
  podiumPlaces,
  previousAwardStep,
  round2GameReady,
  round2ScoringReady,
  round2WinnersMarked,
  rowValue,
  teamIdsOf,
  timerInPlay,
  timerRemainingMs,
  unusedBookNames,
} from "../lib/game";
import { compressSelfie } from "../lib/photo";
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
  markRound2Count,
  markRound2Misses,
  markRound2NextPlace,
  nextPhase,
  nextPictionaryRound,
  registeredPlayers,
  removeLobbyPlayer,
  resetDance,
  resetGameTimer,
  setDancePlaying,
  setPlayerPhoto,
  startRound,
  toggleRound2WinnerTeam,
} from "../lib/rooms";
import { useRoom } from "../lib/useRoom";
import type { ConnectedPlayer, Room, RoomResults, Round2Game } from "../types";

const AWARD_STEP_KEY = "party.awardStep";

/** How long the podium holds on a step before revealing the next place. */
function awardPauseMs(step: number): number {
  if (step === 0) return 5000; // The awards curtain covers the first 2.4 seconds.
  const { beat } = awardShowAt(step);
  if (beat === 0) return 2500;
  return beat === 2 ? 4000 : 3000;
}

function phaseLabel(room: Room | null): string {
  const phase = room?.phase ?? "lobby";
  if (phase === "lobby") return "Lobby";
  if (phase === "briefing") return "Mission briefing";
  if (phase === "names") return "Unused spy names";
  if (phase === "round1") return "Spy Talk";
  if (phase === "round2") return room?.danceDone ? "Round 2 · Dance partners" : "Round 2 · Sasha dance";
  if (phase === "round3") return "Round 3 · Group games";
  if (phase === "reveal") return "Reveal";
  if (phase === "vote") return "Vote";
  if (phase === "awards") return "Awards";
  return "Ended";
}

function nextStepLabel(room: Room): string {
  if (room.phase === "briefing") return "the unused spy names";
  if (room.phase === "names") return "Spy Talk";
  if (room.phase === "round1") return "Round 2 · Sasha dance";
  if (room.phase === "round2") return "Round 3 · Group games";
  if (room.phase === "round3") {
    return ROUND2_GAMES[(room.gameIndex ?? 0) + 1]?.title ?? "voting";
  }
  if (room.phase === "vote") return "the double agent reveal";
  if (room.phase === "reveal") return "the awards";
  return "the next round";
}

function scoreButtonLabel(room: Room, game: Round2Game): string {
  if (game.scoring === "accuracy") return "Score the pictures";
  if (game.scoring === "count") return game.id === "dice" ? "Record the dice" : "Record the cups";
  if (game.scoring === "places") return "Mark finish order";
  if (game.scoring === "winners") return "Pick the winning group";
  return room.round2?.[game.id]?.pictionaryRoundGranted ? "Go to the next artist" : "Pick who guessed right";
}

function MissionBriefing({ doubleCount }: { doubleCount: number }) {
  const briefing = missionBriefing(doubleCount);
  return (
    <div className="briefing" data-testid="mission-briefing">
      <div className="briefing-copy">
        <h1 className="tv-prompt" data-testid="host-prompt">{briefing.setup}</h1>
        <p className="briefing-secret">{briefing.secret}</p>
        <div className="clue-card briefing-mission">
          <p className="kicker">Your mission</p>
          <p>{briefing.mission}</p>
        </div>
        <div className="briefing-notes">
          <section>
            <h2>Keep your book</h2>
            <p>{briefing.book}</p>
          </section>
          <section>
            <h2>Awards</h2>
            <p>Stay in character all night. Everyone picks their top 3 for each award. The podium goes to whoever gets the most votes:</p>
            <ul className="briefing-awards">
              {VOTE_CATEGORIES.map((category) => (
                <li key={category.id}>
                  <span aria-hidden="true">{category.emoji}</span> {category.label}
                </li>
              ))}
            </ul>
          </section>
        </div>
      </div>
      <div className="tv-art briefing-art">
        <DollNest />
      </div>
    </div>
  );
}

function UnusedNamesBoard({ players }: { players: ConnectedPlayer[] }) {
  const unused = unusedBookNames(players);
  const { ref, style } = useNameFit(unused);
  return (
    <div className="unused-names" data-testid="unused-names">
      <h1 className="tv-prompt" data-testid="host-prompt">
        {unused.length ? "Cross these names off your list" : "Every spy name is in play"}
      </h1>
      <p className="unused-names-copy">
        {unused.length
          ? "These spy names were not taken. Cross them off so you don't waste time looking for them later."
          : "Nobody needs to cross names off."}
      </p>
      {unused.length ? (
        <ul className="unused-name-list" ref={ref} style={style}>
          {unused.map((name) => (
            <li key={name}>{name}</li>
          ))}
        </ul>
      ) : null}
    </div>
  );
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
  onPhoto,
  busy = false,
}: {
  players: ConnectedPlayer[];
  onRemove?: (player: ConnectedPlayer) => void;
  onPhoto?: (player: ConnectedPlayer) => void;
  busy?: boolean;
}) {
  if (players.length === 0) return <p className="muted">Waiting for agents to register.</p>;
  return (
    <ul className="dossier-grid" data-testid="player-list">
      {players.map((player) => (
        <li key={player.uid} className={player.connected ? "dossier" : "dossier offline"}>
          {onPhoto || onRemove ? (
            <div className="dossier-avatar">
              {onPhoto ? (
                <button
                  type="button"
                  className="dossier-photo"
                  data-testid={`photo-${player.uid}`}
                  aria-label={`Upload selfie for ${player.name}`}
                  title="Upload selfie"
                  disabled={busy}
                  onClick={() => onPhoto(player)}
                >
                  <img src={player.photo} alt="" />
                </button>
              ) : (
                <img src={player.photo} alt="" />
              )}
              {onRemove ? (
                <button
                  type="button"
                  className="dossier-remove"
                  data-testid={`remove-${player.uid}`}
                  aria-label={`Remove ${player.name}`}
                  title="Remove"
                  disabled={busy}
                  onClick={() => onRemove(player)}
                >
                  ×
                </button>
              ) : null}
            </div>
          ) : (
            <img src={player.photo} alt="" />
          )}
          <p title={player.name}>{player.name}</p>
          {player.connected ? null : <span className="offline-label">Offline</span>}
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
  const winnersFor = (place: 1 | 2 | 3) =>
    place === 1 ? podium.first : place === 2 ? podium.second : podium.third;
  // Beats 1, 2, and 3 reveal third, second, and first place.
  const isShown = (place: 1 | 2 | 3) => beat >= 4 - place;
  const places = PODIUM_PLACES.filter((item) => winnersFor(item.place).length > 0);
  const upNext = places.find((item) => !isShown(item.place));

  return (
    <div className="podium-reveal" data-testid="award-reveal">
      <p className="muted">
        Category {AWARD_SHOWS.findIndex((item) => item.id === show.id) + 1} of {AWARD_SHOWS.length}
        {beat === 0 ? " · Use ← and → to move" : ""}
      </p>
      {places.length === 0 ? <p className="dance-call">No winner for this category.</p> : null}
      <div key={show.id} className="podium-row" aria-live="polite">
        {places.map((item) => {
          const shown = isShown(item.place);
          const state = shown ? " shown" : item === upNext ? " up-next" : "";
          return (
            <section
              key={item.place}
              className={`podium-place place-${item.place}${state}`}
              data-testid={`podium-${item.place}`}
              data-shown={shown}
            >
              <div className="podium-winners">
                {shown ? <WinnerList rows={winnersFor(item.place)} max={item.place === 1 ? 220 : 150} /> : null}
              </div>
              <p className="podium-block">
                <span className="podium-medal" aria-hidden="true">{item.emoji}</span>
                <span className="place-label">{item.label}</span>
              </p>
            </section>
          );
        })}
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
  const [qrUrl, setQrUrl] = useState<string | null>(null);
  const [awardStep, setAwardStep] = useState(0);
  const [awardAutoPlay, setAwardAutoPlay] = useState(true);
  const [musicPlaying, setMusicPlaying] = useState(false);
  const [danceResetKey, setDanceResetKey] = useState(0);
  const [menuOpen, setMenuOpen] = useState(false);
  const [panel, setPanel] = useState<"players" | "scoring" | null>(null);
  const [confirm, setConfirm] = useState<ConfirmPrompt | null>(null);
  const [pictureSlide, setPictureSlide] = useState(0);
  const [clockNow, setClockNow] = useState(() => Date.now());
  const { room, error: roomError } = useRoom(code);
  const photoInputRef = useRef<HTMLInputElement>(null);
  const photoTargetRef = useRef<string | null>(null);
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
  const scoringOpen = phase === "round3" && Boolean(room && game);
  const scoringReady = scoringOpen && Boolean(room && round2ScoringReady(room, game));
  const clockLive = scoringOpen && timerInPlay(room?.timer);
  const clockCounting = Boolean(room?.timer?.running) && (phase === "round1" || (phase === "round3" && Boolean(game?.timerSeconds)));
  const clockRemaining = room?.timer ? timerRemainingMs(room.timer, clockNow) : 0;
  const pictureReveal = phase === "round3" && game?.id === "pictures" && scoringReady;
  const danceOpen = phase === "round2" && !room?.danceDone;
  const themes = missionTracks(phase, room, game);
  const themeSrcs = themes.map((track) => track.src);
  const themePlaying = Boolean(room) && themes.length > 0 && (phase === "lobby" || phase === "briefing" || phase === "names" || (clockCounting && clockRemaining > 0));

  useEffect(() => {
    if (!clockCounting) return undefined;
    setClockNow(Date.now());
    const id = window.setInterval(() => setClockNow(Date.now()), 100);
    return () => window.clearInterval(id);
  }, [clockCounting]);

  useEffect(() => {
    if (phase === "round1" || (phase === "round3" && Boolean(game?.timerSeconds))) return;
    stopCountdownBoom();
  }, [game?.timerSeconds, phase]);

  // Phones cannot hear the TV's audio element, so the room tells their dolls when to dance.
  useEffect(() => {
    if (!code || !danceOpen) return;
    setDancePlaying(code, musicPlaying).catch((err: unknown) => {
      console.warn("Could not sync the dance music to phones.", err);
    });
  }, [code, danceOpen, musicPlaying]);

  const loadedPhase = room?.phase;
  useEffect(() => {
    // Wait for the room, or a refresh during the awards would clear the saved step.
    if (!code || !loadedPhase) return;
    setAwardAutoPlay(true);
    if (loadedPhase === "awards") {
      const stored = Number(sessionStorage.getItem(awardStepKey(code)) ?? "0");
      setAwardStep(Number.isFinite(stored) && stored >= 0 ? stored : 0);
      return;
    }
    setAwardStep(0);
    sessionStorage.removeItem(awardStepKey(code));
  }, [code, loadedPhase]);

  const hostBusy = menuOpen || panel !== null || confirm !== null;

  useEffect(() => {
    if (!pictureReveal) setPictureSlide(0);
  }, [pictureReveal]);

  useEffect(() => {
    if (!pictureReveal || menuOpen || confirm !== null) return undefined;
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.repeat || event.ctrlKey || event.altKey || event.metaKey || event.shiftKey) return;
      if (event.key === "ArrowRight") setPictureSlide((current) => Math.min(PICTURE_SLIDES.length - 1, current + 1));
      else if (event.key === "ArrowLeft") setPictureSlide((current) => Math.max(0, current - 1));
      else return;
      event.preventDefault();
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [pictureReveal, menuOpen, confirm]);
  const autoStep = phase === "awards" && awardAutoPlay && !hostBusy ? autoAwardStep(awardStep, room?.results) : null;

  useEffect(() => {
    if (!code || autoStep === null) return undefined;
    const timer = window.setTimeout(() => {
      setAwardStep(autoStep);
      sessionStorage.setItem(awardStepKey(code), String(autoStep));
    }, awardPauseMs(awardStep));
    return () => window.clearTimeout(timer);
  }, [code, awardStep, autoStep]);

  // No dependency list: the handler always needs the latest step and results.
  useEffect(() => {
    if (phase !== "awards" || hostBusy) return undefined;
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.repeat || event.ctrlKey || event.altKey || event.metaKey || event.shiftKey) return;
      if (event.key === "ArrowRight") goNext();
      else if (event.key === "ArrowLeft") goBackAward();
      else return;
      event.preventDefault();
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  });

  const doubles = useMemo(() => {
    if (!room?.reveal?.doubles) return [];
    return players.filter((player) => room.reveal?.doubles[player.uid]);
  }, [players, room?.reveal?.doubles]);

  useEffect(() => {
    setPanel(null);
    setConfirm(null);
  }, [code, phase, room?.gameIndex]);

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

  function goToAward(step: number, autoPlay: boolean) {
    if (!code) return;
    setAwardAutoPlay(autoPlay);
    setAwardStep(step);
    sessionStorage.setItem(awardStepKey(code), String(step));
  }

  function goBackAward() {
    const previous = previousAwardStep(awardStep, room?.results);
    // Hold after going back so the podium doesn't replay over the host.
    if (previous !== null) goToAward(previous, false);
  }

  function goNext() {
    if (!room || !code) return;
    if (phase === "awards") {
      const next = nextAwardStep(awardStep, room.results);
      if (next === null) confirmEnd();
      else goToAward(next, true);
      return;
    }
    if (phase === "round3" && game && !round2GameReady(room, game)) {
      setError(
        scoringReady
          ? "Mark the winners and send intel to start the next game."
          : "Finish the clock, then mark the winners.",
      );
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
        {code && themeSrcs.length > 0 ? <MissionMusic playing={themePlaying} srcs={themeSrcs} /> : null}
        <p className="sr-only">Countdown boom sound: CountDownBoom.flac Copyright 2013 Iwan Gabovitch, CC-BY 3.0</p>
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
                    detail: "This closes the lobby and shows the mission briefing.",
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
            {phase === "awards" ? (
              <button type="button" role="menuitem" data-testid="back" disabled={busy || awardStep === 0} onClick={goBackAward}>
                Back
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
            {phase === "round2" ? (
              <button
                type="button"
                role="menuitem"
                data-testid="dance-reset-menu"
                disabled={busy}
                onClick={() =>
                  setConfirm({
                    title: "Start the dance over?",
                    detail: "This rewinds the song and clears any partners marked so far.",
                    label: "Start over",
                    run: () =>
                      run(async () => {
                        setMusicPlaying(false);
                        setDanceResetKey((current) => current + 1);
                        await resetDance(code);
                      }),
                  })
                }
              >
                Start over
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
          <section key={phase} className={`panel stage tv-stage tv-${phase}${pictureReveal ? " picture-reveal" : ""}`}>
            {phase === "lobby" ? (
              <div className="lobby-stage">
                <div className="lobby-brief">
                  <h1 className="sr-only" data-testid="room-code">{code}</h1>
                  <div className="lobby-scan">
                    {qrUrl ? <img className="qr" src={qrUrl} alt={`QR code to join room ${code}`} /> : null}
                  </div>
                  <div className="lobby-copy">
                    <p className="phase" data-testid="host-phase">{phaseLabel(room)}</p>
                    <p className="prompt" data-testid="host-prompt">{PHASE_PROMPTS.lobby}</p>
                    <p className="join-line">
                      Agents open{" "}
                      <a href={joinUrl}>{joinUrl.replace(/^https?:\/\//, "")}</a>
                    </p>
                    <p className="stamp" lang="ru">Совершенно секретно</p>
                  </div>
                  <div className="lobby-art">
                    <div className="tv-art">
                      <DollNest />
                    </div>
                  </div>
                </div>
                <div className="lobby-players">
                  <div className="panel-head dossier-head">
                    <h2>Dossiers</h2>
                    <p className="muted">{liveCount} phones connected</p>
                    <p className="count" data-testid="player-count">{players.length}</p>
                  </div>
                  <FittedDossiers players={players} max={168} />
                </div>
              </div>
            ) : phase === "awards" ? (
              <>
                <p className="kicker" data-testid="host-phase">{phaseLabel(room)}</p>
                <h1 className="tv-prompt" data-testid="host-prompt">
                  {awardShowAt(awardStep).show.emoji} {awardShowAt(awardStep).show.title}
                </h1>
              </>
            ) : phase === "briefing" ? (
              <>
                <p className="kicker" data-testid="host-phase">{phaseLabel(room)}</p>
                <MissionBriefing doubleCount={room?.doubleCount ?? 1} />
                <button
                  type="button"
                  className="stage-next"
                  data-testid="stage-next"
                  disabled={busy}
                  onClick={goNext}
                >
                  Next &gt;
                </button>
              </>
            ) : phase === "names" ? (
              <>
                <p className="kicker" data-testid="host-phase">{phaseLabel(room)}</p>
                <UnusedNamesBoard players={players} />
                <button
                  type="button"
                  className="stage-next"
                  data-testid="stage-next"
                  disabled={busy}
                  onClick={goNext}
                >
                  Next &gt;
                </button>
              </>
            ) : phase === "round1" ? (
              <>
                <p className="kicker" data-testid="host-phase">{phaseLabel(room)}</p>
                <p className="dance-call" data-testid="host-prompt">{round1HostBrief(room?.doubleCount ?? 1)}</p>
              </>
            ) : (
              <>
                <p className="kicker" data-testid="host-phase">{phaseLabel(room)}</p>
                <h1 className="tv-prompt" data-testid="host-prompt">
                  {pictureReveal ? "Matt's pictures in order" : room?.prompt}
                </h1>
              </>
            )}

            {phase === "vote" ? (
              <p className="muted" data-testid="vote-count">
                {players.filter((player) => Object.keys(player.huntGuesses).length > 0).length} of {players.length} finished voting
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
                <div className="dance-controls">
                  {room?.danceDone ? null : (
                    <DanceMusic
                      playing={musicPlaying}
                      onPlayingChange={setMusicPlaying}
                      resetKey={danceResetKey}
                    />
                  )}
                  <button
                    type="button"
                    className="secondary"
                    data-testid="dance-reset"
                    disabled={busy}
                    onClick={() =>
                      setConfirm({
                        title: "Start the dance over?",
                        detail: "This rewinds the song and clears any partners marked so far.",
                        label: "Start over",
                        run: () =>
                          run(async () => {
                            setMusicPlaying(false);
                            setDanceResetKey((current) => current + 1);
                            await resetDance(code);
                          }),
                      })
                    }
                  >
                    Start over
                  </button>
                </div>
              </>
            ) : null}

            {phase === "round3" && game && !pictureReveal ? (
              <div className={clockLive ? "tv-game-head live" : "tv-game-head"}>
                <div className="clue-card">
                  {game.scoring === "pictionary" ? (
                    <p className="artist-call" data-testid="artist-call">
                      {clockLive
                        ? "Agree on 1 best guess"
                        : room?.timer?.ended
                          ? "What is your group's guess?"
                          : `Send up artist number ${currentPictionaryIndex(room!, game) + 1}`}
                    </p>
                  ) : null}
                  {game.scoring === "pictionary" && clockLive ? null : (
                    <p>{game.rules}</p>
                  )}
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

            {scoringReady && room && game && !round2GameReady(room, game) && !pictureReveal ? (
              <button
                type="button"
                className="score-call"
                data-testid="score-call"
                onClick={() => setPanel("scoring")}
              >
                {scoreButtonLabel(room, game)}
              </button>
            ) : null}

            {pictureReveal ? (
              <PhotoSlideshow index={pictureSlide} onIndexChange={setPictureSlide} />
            ) : null}

            {pictureReveal && code ? (
              <div className="picture-reveal-tools">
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
                <button
                  type="button"
                  className="secondary"
                  data-testid="timer-reset"
                  onClick={() => {
                    stopCountdownBoom();
                    void run(() => resetGameTimer(code));
                  }}
                >
                  Reset clock
                </button>
              </div>
            ) : null}

            {phase === "round3" && room?.teams && !clockLive && !pictureReveal ? (
              <GroupBoard room={room} players={players} />
            ) : null}

            {phase === "vote" || phase === "ended" ? (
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
            <div className="players-rejoin">
              <p className="join-line">
                Agents open{" "}
                <a href={joinUrl}>{joinUrl.replace(/^https?:\/\//, "")}</a>
              </p>
              {qrUrl ? <img className="qr" src={qrUrl} alt={`QR code to join room ${code}`} /> : null}
            </div>
            <p className="muted">{liveCount} phones connected</p>
            {phase !== "ended" && players.length > 0 ? (
              <p className="muted">Click an agent's photo to upload a new selfie.</p>
            ) : null}
            {phase === "lobby" ? (
              <p className="muted">Remove a dossier if someone registered twice or picked the wrong name.</p>
            ) : null}
            {error ? <p className="banner" role="alert">{error}</p> : null}
            <DossierGrid
              players={players}
              busy={busy}
              onPhoto={
                phase !== "ended"
                  ? (player) => {
                      photoTargetRef.current = player.uid;
                      photoInputRef.current?.click();
                    }
                  : undefined
              }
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
          {/* Kept outside the dialog: cancelling a file picker fires a bubbling cancel event that would close it. */}
          <input
            ref={photoInputRef}
            type="file"
            accept="image/*"
            hidden
            data-testid="host-selfie-input"
            onChange={(event) => {
              const file = event.target.files?.[0];
              event.target.value = "";
              const uid = photoTargetRef.current;
              photoTargetRef.current = null;
              if (!file || !uid) return;
              void run(async () => {
                if (!file.type.startsWith("image/")) throw new Error("Pick an image file for the selfie.");
                await setPlayerPhoto(code, uid, await compressSelfie(file));
              });
            }}
          />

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
                {game.scoring === "count" ? (
                  <>
                    <p className="muted">
                      {game.id === "dice"
                        ? `Count how many people got 5 matching dice. Each one is 1 intel name, up to ${countMaxFor(game)}.`
                        : `Count the candy canes in each cup. Each one is 1 intel name, up to ${CANDY_MAX}.`}
                    </p>
                    {teamIdsOf(room).map((teamId, index) => (
                      <div key={teamId} className="winner-pick">
                        <p>
                          Group {index + 1}
                          {typeof room.round2?.[game.id]?.counts?.[teamId] === "number"
                            ? ` · ${countNames(room.round2[game.id].counts![teamId], countMaxFor(game))} names`
                            : ""}
                        </p>
                        <div className="controls">
                          {Array.from({ length: countMaxFor(game) + 1 }, (_, count) => (
                            <button
                              key={count}
                              type="button"
                              className={room.round2?.[game.id]?.counts?.[teamId] === count ? undefined : "secondary"}
                              data-testid={`count-${teamId}-${count}`}
                              disabled={busy || Boolean(room.round2?.[game.id]?.granted)}
                              onClick={() => void run(() => markRound2Count(code, teamId, count))}
                            >
                              {count}
                            </button>
                          ))}
                        </div>
                      </div>
                    ))}
                  </>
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
                      Drawing {currentPictionaryIndex(room, game) + 1} of {pictionaryRoundCount(game)}. Tap every group that guessed right. Each one gets 1 intel name.
                    </p>
                    <div className="controls">
                      {teamIdsOf(room).map((teamId, index) => {
                        const won = Boolean(room.round2?.[game.id]?.winnerTeams?.[teamId]);
                        return (
                          <button
                            key={teamId}
                            type="button"
                            className={won ? undefined : "secondary"}
                            aria-pressed={won}
                            data-testid={`pictionary-win-${teamId}`}
                            disabled={busy || Boolean(room.round2?.[game.id]?.pictionaryRoundGranted)}
                            onClick={() => void run(() => toggleRound2WinnerTeam(code, teamId))}
                          >
                            Group {index + 1}{won ? " ✓" : ""}
                          </button>
                        );
                      })}
                    </div>
                    {room.round2?.[game.id]?.pictionaryRoundGranted
                    && currentPictionaryIndex(room, game) < pictionaryRoundCount(game) - 1 ? (
                      <button
                        type="button"
                        data-testid="next-drawing"
                        disabled={busy}
                        onClick={() =>
                          setConfirm({
                            title: "Move to the next artist?",
                            detail: `This starts drawing ${currentPictionaryIndex(room, game) + 2} of ${pictionaryRoundCount(game)}.`,
                            label: "Next artist",
                            run: () => run(() => nextPictionaryRound(code)),
                          })
                        }
                      >
                        Next artist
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
                      ? Object.keys(room.round2?.[game.id]?.winnerTeams ?? {}).length > 0 ? "Send 1 intel name" : "Nobody got it right"
                      : game.scoring === "count" || game.scoring === "accuracy"
                        ? "Send intel"
                        : "Send winner intel"}
                </button>
                {!round2GameReady(room, game) ? (
                  <p className="muted">
                    {game.scoring === "pictionary" && currentPictionaryIndex(room, game) < pictionaryRoundCount(game) - 1
                      ? "This also moves to the next artist."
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
