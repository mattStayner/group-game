import { useEffect, useMemo, useState, type CSSProperties } from "react";
import QRCode from "qrcode";
import { DollNest, Matryoshka } from "../components/Matryoshka";
import { PhaseCurtain } from "../components/PhaseCurtain";
import { AWARD_SHOWS, GAME_TITLE, PODIUM_PLACES, ROUND2_GAMES, THANK_YOU_MESSAGE } from "../lib/content";
import { emulatorMode } from "../lib/firebase";
import {
  awardShowAt,
  currentRound2Game,
  nextAwardStep,
  podiumPlaces,
  round2WinnersMarked,
  rowValue,
  teamMemberIds,
} from "../lib/game";
import {
  claimHostRoom,
  clearStuckHandshakes,
  connectedPlayers,
  createFreshRoom,
  describeError,
  endRoom,
  grantPhotoIntel,
  grantRound2Intel,
  markPhotoPlace,
  markRound2GroupWinner,
  markRound2IndividualWinner,
  nextPhase,
  registeredPlayers,
  removeLobbyPlayer,
  startRound,
} from "../lib/rooms";
import { useRoom } from "../lib/useRoom";
import type { ConnectedPlayer, Room, RoomResults } from "../types";

const AWARD_STEP_KEY = "party.awardStep";

function phaseLabel(room: Room | null): string {
  const phase = room?.phase ?? "lobby";
  if (phase === "lobby") return "Lobby";
  if (phase === "round1") return "Round 1 · Handshake";
  if (phase === "round2") return "Round 2 · Minute to Win It";
  if (phase === "dance") return "Sasha break";
  if (phase === "round3") return "Round 3 · Photo order";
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
        const place = room.photoPlaces?.[teamId];
        return (
          <section key={teamId} className="group-card">
            <h2>Group {index + 1}</h2>
            {place ? <p className="muted">{place === 1 ? "1st" : place === 2 ? "2nd" : "3rd"} place</p> : null}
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

            {room?.doubleCount && phase !== "lobby" && phase !== "reveal" && phase !== "awards" && phase !== "ended" ? (
              <p className="done-card" data-testid="double-count">
                {room.doubleCount === 1 ? "1 double agent is hiding" : `${room.doubleCount} double agents are hiding`}
              </p>
            ) : null}

            {phase === "dance" ? (
              <>
                <p className="dance-call">Play the Sasha track. Then agents mark who they danced with.</p>
                <DollNest dancing className="tv-dance" />
              </>
            ) : null}

            {phase === "round2" && game ? (
              <div className="clue-card">
                <p>{game.rules}</p>
                <p className="muted">
                  Game {(room?.gameIndex ?? 0) + 1} of {ROUND2_GAMES.length}
                  {game.winnerType === "group" ? " · group win" : " · winner from each group"}
                </p>
              </div>
            ) : null}

            {phase === "round3" && room && !room.huntOpen ? (
              <p className="dance-call">Each group puts the printed photos in order. Mark 1st, 2nd, and 3rd, then send intel.</p>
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

            {(phase === "round2" || phase === "round3") && room?.teams ? (
              <GroupBoard room={room} players={players} />
            ) : null}

            {phase !== "reveal" && phase !== "awards" && phase !== "round2" && phase !== "round3" ? (
              <>
                <div className="panel-head dossier-head">
                  <h2>Dossiers</h2>
                  <p className="count" data-testid="player-count">{players.length}</p>
                </div>
                <p className="muted">{liveCount} phones connected</p>
                <DossierGrid players={players} />
              </>
            ) : null}

            {phase === "round2" || phase === "round3" ? (
              <p className="muted">{liveCount} phones connected</p>
            ) : null}
          </section>

          <section className="panel host-controls">
            <p className="kicker">Laptop controls</p>
            <div className="controls">
              <button
                type="button"
                data-testid="start"
                disabled={busy || phase !== "lobby"}
                onClick={() => void run(() => startRound(code))}
              >
                Start
              </button>
              <button
                type="button"
                data-testid="next"
                disabled={busy || phase === "lobby" || phase === "ended"}
                onClick={() => {
                  if (!room) return;
                  if (phase === "awards") {
                    const next = nextAwardStep(awardStep, room.results);
                    if (next === null) {
                      void run(() => endRoom(code));
                      return;
                    }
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
                onClick={() => void run(() => endRoom(code))}
              >
                End
              </button>
              {phase === "ended" ? (
                <button
                  type="button"
                  disabled={busy}
                  onClick={() => void run(async () => setCode(await createFreshRoom()))}
                >
                  New room
                </button>
              ) : null}
            </div>

            {phase === "round1" ? (
              <div className="host-recover">
                <p className="muted">If a handshake freezes both phones, clear it and let them ask again.</p>
                <button
                  type="button"
                  className="secondary"
                  data-testid="clear-handshakes"
                  disabled={busy}
                  onClick={() => void run(() => clearStuckHandshakes(code))}
                >
                  Clear stuck handshakes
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
                        onClick={() => {
                          if (!window.confirm(`Remove ${player.name} from the lobby?`)) return;
                          void run(() => removeLobbyPlayer(code, player.uid));
                        }}
                      >
                        Remove
                      </button>
                    </li>
                  ))}
                </ul>
              </div>
            ) : null}

            {phase === "round2" && room && game ? (
              <div className="host-game" data-testid="round2-controls">
                <h2>{game.title}</h2>
                {game.winnerType === "group" ? (
                  <div className="controls">
                    {Object.keys(room.teams ?? {}).map((teamId, index) => (
                      <button
                        key={teamId}
                        type="button"
                        className={room.round2?.[game.id]?.winnerTeam === teamId ? undefined : "secondary"}
                        data-testid={`win-group-${teamId}`}
                        disabled={busy || Boolean(room.round2?.[game.id]?.granted)}
                        onClick={() => void run(() => markRound2GroupWinner(code, teamId))}
                      >
                        Group {index + 1} wins
                      </button>
                    ))}
                  </div>
                ) : (
                  Object.entries(room.teams ?? {}).map(([teamId, members], index) => (
                    <div key={teamId} className="winner-pick">
                      <p>Group {index + 1} winner</p>
                      <div className="controls">
                        {teamMemberIds(room.teams, teamId).map((uid) => {
                          const player = players.find((item) => item.uid === uid);
                          if (!player || !members[uid]) return null;
                          return (
                            <button
                              key={uid}
                              type="button"
                              className={room.round2?.[game.id]?.winners?.[teamId] === uid ? undefined : "secondary"}
                              disabled={busy || Boolean(room.round2?.[game.id]?.granted)}
                              onClick={() => void run(() => markRound2IndividualWinner(code, teamId, uid))}
                            >
                              {player.name}
                            </button>
                          );
                        })}
                      </div>
                    </div>
                  ))
                )}
                <button
                  type="button"
                  data-testid="grant-round2"
                  disabled={busy || Boolean(room.round2?.[game.id]?.granted) || !round2WinnersMarked(room, game)}
                  onClick={() => void run(() => grantRound2Intel(code))}
                >
                  {room.round2?.[game.id]?.granted ? "Intel sent" : "Send winner intel"}
                </button>
              </div>
            ) : null}

            {phase === "round3" && room && !room.huntOpen ? (
              <div className="host-game" data-testid="photo-controls">
                <h2>Photo finish</h2>
                {Object.keys(room.teams ?? {}).map((teamId, index) => (
                  <div key={teamId} className="winner-pick">
                    <p>Group {index + 1}</p>
                    <div className="controls">
                      {([1, 2, 3] as const).map((place) => (
                        <button
                          key={place}
                          type="button"
                          className={room.photoPlaces?.[teamId] === place ? undefined : "secondary"}
                          data-testid={`place-${teamId}-${place}`}
                          disabled={busy}
                          onClick={() => void run(() => markPhotoPlace(code, teamId, place))}
                        >
                          {place === 1 ? "1st" : place === 2 ? "2nd" : "3rd"}
                        </button>
                      ))}
                    </div>
                  </div>
                ))}
                <button
                  type="button"
                  data-testid="grant-photo"
                  disabled={busy}
                  onClick={() => void run(() => grantPhotoIntel(code))}
                >
                  Send photo intel
                </button>
              </div>
            ) : null}
          </section>
        </>
      ) : null}
    </main>
  );
}
