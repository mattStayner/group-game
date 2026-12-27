import { useEffect, useMemo, useRef, useState, type CSSProperties } from "react";
import QRCode from "qrcode";
import { HostPinDialog, type HostPinMode } from "../components/HostPinDialog";
import { DollNest } from "../components/DollNest";
import { Matryoshka } from "../components/Matryoshka";
import { PhaseCurtain } from "../components/PhaseCurtain";
import { HostBombTimer } from "../components/HostBombTimer";
import { AWARD_SHOWS, GAME_TITLE, PODIUM_PLACES, ROUND1_TIMER_SECONDS, ROUND2_GAMES, THANK_YOU_MESSAGE, round1HostBrief, round2HostDanceBrief, round2SelectBrief } from "../lib/content";
import { emulatorMode } from "../lib/firebase";
import { hostPinIsSet, saveHostPin, verifyHostPin } from "../lib/hostPin";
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
  round2WinnersMarked,
  rowValue,
  teamIdsOf,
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
  startRound,
  toggleRound2WinnerTeam,
} from "../lib/rooms";
import { useRoom } from "../lib/useRoom";
import type { ConnectedPlayer, Room, RoomResults } from "../types";

const AWARD_STEP_KEY = "party.awardStep";
const UNLOCK_MS = 2 * 60 * 1000;

type PinPrompt = {
  mode: HostPinMode;
  title: string;
  detail?: string;
  run?: () => void | Promise<void>;
};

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

function GroupBoard({ room, players }: { room: Room; players: ConnectedPlayer[] }) {
  const teams = Object.entries(room.teams ?? {});
  return (
    <div className="group-board" data-testid="group-board">
      {teams.map(([teamId, members], index) => {
        const group = players.filter((player) => members[player.uid]);
        return (
          <section key={teamId} className="group-card">
            <h2>Group {index + 1}</h2>
            <DossierGrid players={group} />
          </section>
        );
      })}
    </div>
  );
}

function DossierGrid({ players }: { players: ConnectedPlayer[] }) {
  if (players.length === 0) return <p className="muted">Waiting for agents to register.</p>;
  return (
    <ul className="dossier-grid" data-testid="player-list">
      {players.map((player) => (
        <li key={player.uid} className={player.connected ? "dossier" : "dossier offline"}>
          <img src={player.photo} alt="" />
          <p title={player.name}>{player.name}</p>
          {player.connected ? null : <span className="offline-label">Offline</span>}
        </li>
      ))}
    </ul>
  );
}

function DoubleAgentReveal({ players }: { players: ConnectedPlayer[] }) {
  return (
    <ul className="doll-reveal" data-testid="double-reveal">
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
          {hasAny ? "Tap Next to reveal third place, then second, then first." : "No winner for this category."}
        </p>
      ) : null}
      {revealed.map((item) => (
        <section key={item.place} className={item.place === 1 ? "podium-place first" : "podium-place"}>
          <p className="place-label">
            <span aria-hidden="true">{item.emoji}</span> {item.label}
          </p>
          <ul className="winner-list">
            {winnersFor(item.place).map((row) => (
              <li key={row.uid}>
                <img src={row.photo} alt="" />
                <div>
                  <p className="winner-name">{row.name}</p>
                  <p className="muted">
                    {"score" in row
                      ? `${rowValue(row)} correct`
                      : `${rowValue(row)} ${rowValue(row) === 1 ? "vote" : "votes"}`}
                  </p>
                </div>
              </li>
            ))}
          </ul>
        </section>
      ))}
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
  const [pinSet, setPinSet] = useState(() => hostPinIsSet());
  const [unlocked, setUnlocked] = useState(false);
  const [unlockAt, setUnlockAt] = useState(0);
  const [pinPrompt, setPinPrompt] = useState<PinPrompt | null>(() =>
    hostPinIsSet()
      ? null
      : {
          mode: "setup",
          title: "Set a host PIN",
          detail: "This PIN locks laptop controls so a tap cannot skip a round, end the game, or remove a player.",
        },
  );
  const [pinError, setPinError] = useState<string | null>(null);
  const [pinBusy, setPinBusy] = useState(false);
  const pendingAction = useRef<(() => void | Promise<void>) | null>(null);
  const { room, error: roomError } = useRoom(code);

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
    if (!unlocked) return undefined;
    const remaining = Math.max(0, unlockAt + UNLOCK_MS - Date.now());
    const timer = window.setTimeout(() => setUnlocked(false), remaining);
    return () => window.clearTimeout(timer);
  }, [unlocked, unlockAt]);

  function bumpUnlock() {
    setUnlocked(true);
    setUnlockAt(Date.now());
  }

  function requestUnlock(after?: () => void | Promise<void>) {
    pendingAction.current = after ?? null;
    setPinError(null);
    setPinPrompt({
      mode: "unlock",
      title: "Unlock laptop controls",
      detail: "Enter the host PIN.",
    });
  }

  function requirePin(title: string, detail: string, action: () => void | Promise<void>) {
    if (!pinSet) {
      setPinPrompt({
        mode: "setup",
        title: "Set a host PIN",
        detail: "This PIN locks laptop controls so a tap cannot skip a round, end the game, or remove a player.",
      });
      return;
    }
    pendingAction.current = action;
    setPinError(null);
    setPinPrompt({ mode: "confirm", title, detail, run: action });
  }

  async function run(action: () => Promise<void>) {
    bumpUnlock();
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

  async function submitPin(pins: { pin: string; nextPin?: string }) {
    if (!pinPrompt) return;
    setPinBusy(true);
    setPinError(null);
    try {
      if (pinPrompt.mode === "setup") {
        await saveHostPin(pins.pin);
        setPinSet(true);
        bumpUnlock();
        setPinPrompt(null);
        return;
      }
      if (!(await verifyHostPin(pins.pin))) {
        setPinError("That PIN is wrong.");
        return;
      }
      if (pinPrompt.mode === "change") {
        if (!pins.nextPin) {
          setPinError("Enter a new 4-digit PIN.");
          return;
        }
        await saveHostPin(pins.nextPin);
        bumpUnlock();
        setPinPrompt(null);
        return;
      }
      const after = pendingAction.current ?? pinPrompt.run ?? null;
      pendingAction.current = null;
      setPinPrompt(null);
      if (pinPrompt.mode === "unlock") bumpUnlock();
      if (after) await after();
    } catch (err) {
      setPinError(describeError(err));
    } finally {
      setPinBusy(false);
    }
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

  return (
    <main className="shell host-shell">
      <header className="topbar">
        <p className="brand"><Matryoshka />{GAME_TITLE}</p>
        <p className="role">Host TV</p>
        {emulatorMode ? <p className="badge">Local emulator</p> : null}
      </header>

      {error || roomError ? (
        <p className="banner" role="alert">{error || roomError}</p>
      ) : null}

      {!code ? <p className="status">Creating a room…</p> : null}

      {code ? (
        <>
          <PhaseCurtain phase={room?.phase} label={phaseLabel(room)} />
          <section key={phase} className="panel stage tv-stage">
            {phase === "lobby" ? (
              <div className="lobby-stage">
                <div>
                  <p className="kicker">Room code</p>
                  <h1 className="room-code" data-testid="room-code">{code}</h1>
                  <p className="join-line">
                    Agents open{" "}
                    <a href={joinUrl}>{joinUrl.replace(/^https?:\/\//, "")}</a>
                  </p>
                  <div className="row">
                    <button type="button" className="secondary" onClick={() => void copyLink()}>
                      {copied ? "Copied" : "Copy join link"}
                    </button>
                  </div>
                  {qrUrl ? <img className="qr" src={qrUrl} alt={`QR code to join room ${code}`} /> : null}
                </div>
                <div className="lobby-art">
                  <DollNest />
                  <p className="stamp" lang="ru">Совершенно секретно</p>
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

            {phase === "lobby" ? (
              <>
                <p className="phase" data-testid="host-phase">{phaseLabel(room)}</p>
                <p className="prompt" data-testid="host-prompt">{room?.prompt}</p>
              </>
            ) : null}

            {room?.doubleCount && phase !== "lobby" && phase !== "round1" && phase !== "reveal" && phase !== "awards" && phase !== "ended" ? (
              <p className="done-card" data-testid="double-count">
                {room.doubleCount === 1 ? "1 double agent is hiding" : `${room.doubleCount} double agents are hiding`}
              </p>
            ) : null}

            {phase === "round1" && code ? (
              <>
                <HostBombTimer
                  code={code}
                  timer={room?.timer}
                  durationSeconds={ROUND1_TIMER_SECONDS}
                  silent
                  label="Timer"
                />
              </>
            ) : null}

            {phase === "round2" ? (
              <>
                <p className="dance-call">
                  {room?.danceDone ? round2SelectBrief() : round2HostDanceBrief()}
                </p>
                <DollNest dancing={!room?.danceDone} className="tv-dance" />
              </>
            ) : null}

            {phase === "round3" && !room?.huntOpen && game ? (
              <>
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
              </>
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

            {phase === "round3" && room?.teams && !room.huntOpen ? (
              <GroupBoard room={room} players={players} />
            ) : null}

            {phase !== "reveal" && phase !== "awards" && !(phase === "round3" && !room?.huntOpen) ? (
              <>
                <div className="panel-head dossier-head">
                  <h2>Dossiers</h2>
                  <p className="count" data-testid="player-count">{players.length}</p>
                </div>
                <p className="muted">{liveCount} phones connected</p>
                <DossierGrid players={players} />
              </>
            ) : null}

            {phase === "round3" && !room?.huntOpen ? (
              <p className="muted">{liveCount} phones connected</p>
            ) : null}
          </section>

          <section className="panel host-controls">
            <div className="panel-head">
              <p className="kicker">Laptop controls</p>
              {pinSet && unlocked ? (
                <div className="row">
                  <button
                    type="button"
                    className="secondary"
                    data-testid="change-pin"
                    onClick={() => {
                      setPinError(null);
                      setPinPrompt({
                        mode: "change",
                        title: "Change host PIN",
                        detail: "Enter the current PIN, then the new one.",
                      });
                    }}
                  >
                    Change PIN
                  </button>
                  <button
                    type="button"
                    className="secondary"
                    data-testid="lock-controls"
                    onClick={() => setUnlocked(false)}
                  >
                    Lock
                  </button>
                </div>
              ) : null}
            </div>
            {!pinSet ? (
              <div className="host-lock" data-testid="controls-locked">
                <p>Set a host PIN before using laptop controls.</p>
                <button
                  type="button"
                  data-testid="setup-pin"
                  onClick={() =>
                    setPinPrompt({
                      mode: "setup",
                      title: "Set a host PIN",
                      detail: "This PIN locks laptop controls so a tap cannot skip a round, end the game, or remove a player.",
                    })
                  }
                >
                  Set PIN
                </button>
              </div>
            ) : !unlocked ? (
              <div className="host-lock" data-testid="controls-locked">
                <p>Controls are locked so a tap cannot skip a round, end the game, or remove a player.</p>
                <button type="button" data-testid="unlock-controls" onClick={() => requestUnlock()}>
                  Unlock
                </button>
              </div>
            ) : (
              <>
                <div className="controls">
                  <button
                    type="button"
                    data-testid="start"
                    disabled={busy || phase !== "lobby"}
                    onClick={() =>
                      requirePin("Start the game", "Enter the host PIN to start.", () => run(() => startRound(code)))
                    }
                  >
                    Start
                  </button>
                  <button
                    type="button"
                    data-testid="next"
                    disabled={busy || phase === "lobby" || phase === "ended" || (phase === "round2" && !room?.danceDone)}
                    onClick={() => {
                      if (!room) return;
                      if (phase === "awards") {
                        const next = nextAwardStep(awardStep, room.results);
                        if (next === null) {
                          requirePin("End the game", "Enter the host PIN to end the game.", () =>
                            run(() => endRoom(code)),
                          );
                          return;
                        }
                        bumpUnlock();
                        setAwardStep(next);
                        sessionStorage.setItem(awardStepKey(code), String(next));
                        return;
                      }
                      void run(() => nextPhase(code, room));
                    }}
                  >
                    Next
                  </button>
                  <button
                    type="button"
                    className="secondary"
                    data-testid="end"
                    disabled={busy || phase === "ended"}
                    onClick={() =>
                      requirePin("End the game", "Enter the host PIN to end the game.", () => run(() => endRoom(code)))
                    }
                  >
                    End
                  </button>
                  {phase === "ended" ? (
                    <button
                      type="button"
                      disabled={busy}
                      onClick={() =>
                        requirePin("Start a new room", "Enter the host PIN to close this room and make a new code.", async () => {
                          await run(async () => setCode(await createFreshRoom()));
                        })
                      }
                    >
                      New room
                    </button>
                  ) : null}
                </div>

                {phase === "round2" ? (
                  <div className="host-game" data-testid="dance-controls">
                    {room?.danceDone ? (
                      <p className="muted">Players are marking who they danced with.</p>
                    ) : (
                      <>
                        <button
                          type="button"
                          data-testid="dance-done"
                          disabled={busy}
                          onClick={() => void run(() => markDanceDone(code))}
                        >
                          Dance done
                        </button>
                        <p className="muted">Tap Dance done when the song ends.</p>
                      </>
                    )}
                  </div>
                ) : null}

                {phase === "round1" ? (
                  <div className="host-recover">
                    <p className="muted">If two phones freeze during a conversation, clear them and let those spies ask again.</p>
                    <button
                      type="button"
                      className="secondary"
                      data-testid="clear-handshakes"
                      disabled={busy}
                      onClick={() =>
                        requirePin(
                          "Clear stuck conversations",
                          "Enter the host PIN to reset every open conversation.",
                          () => run(() => clearStuckHandshakes(code)),
                        )
                      }
                    >
                      Clear stuck conversations
                    </button>
                  </div>
                ) : null}

                {phase === "lobby" && players.length > 0 ? (
                  <div className="host-recover" data-testid="lobby-remove">
                    <p className="muted">Remove a dossier if someone registered twice or picked the wrong name.</p>
                    <ul className="host-agent-list">
                      {players.map((player) => (
                        <li key={player.uid}>
                          <span>{player.name}{player.connected ? "" : " · offline"}</span>
                          <button
                            type="button"
                            className="secondary"
                            data-testid={`remove-${player.uid}`}
                            disabled={busy}
                            onClick={() =>
                              requirePin(
                                `Remove ${player.name}`,
                                `Enter the host PIN to remove ${player.name} from the lobby.`,
                                () => run(() => removeLobbyPlayer(code, player.uid)),
                              )
                            }
                          >
                            Remove
                          </button>
                        </li>
                      ))}
                    </ul>
                  </div>
                ) : null}

                {phase === "round3" && room && game && !room.huntOpen ? (
                  <div className="host-game" data-testid="round2-controls">
                    <h2>{game.title}</h2>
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
                            onClick={() => void run(() => nextPictionaryRound(code))}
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
                      <p className="muted">Send intel before Next.</p>
                    ) : null}
                  </div>
                ) : null}

              </>
            )}
          </section>
        </>
      ) : null}
      <HostPinDialog
        open={Boolean(pinPrompt)}
        mode={pinPrompt?.mode ?? "unlock"}
        title={pinPrompt?.title ?? "Host PIN"}
        detail={pinPrompt?.detail}
        busy={pinBusy}
        error={pinError}
        onCancel={
          pinPrompt?.mode === "setup"
            ? undefined
            : () => {
                pendingAction.current = null;
                setPinPrompt(null);
                setPinError(null);
              }
        }
        onSubmit={(pins) => void submitPin(pins)}
      />
    </main>
  );
}
