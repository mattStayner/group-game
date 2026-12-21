import { useEffect, useMemo, useState } from "react";
import QRCode from "qrcode";
import { AWARD_SHOWS, GAME_TITLE, PODIUM_PLACES, STATION_IDS, THANK_YOU_MESSAGE } from "../lib/content";
import { emulatorMode } from "../lib/firebase";
import { awardShowAt, nextAwardStep, podiumPlaces, rowValue, stationLabel } from "../lib/game";
import {
  claimHostRoom,
  connectedPlayers,
  createFreshRoom,
  describeError,
  endRoom,
  nextPhase,
  registeredPlayers,
  startRound,
} from "../lib/rooms";
import { useRoom, useStationSecrets } from "../lib/useRoom";
import type { ConnectedPlayer, Room, RoomResults } from "../types";



const AWARD_STEP_KEY = "party.awardStep";

function phaseLabel(room: Room | null): string {
  const phase = room?.phase ?? "lobby";
  if (phase === "lobby") return "Lobby";
  if (phase === "round1") return "Round 1 · Mixer";
  if (phase === "round2") return "Round 2 · Stations";
  if (phase === "dance") return "Sasha break";
  if (phase === "round3") return "Round 3 · Double agents";
  if (phase === "reveal") return "Reveal";
  if (phase === "parade") return "Parade";
  if (phase === "vote") return "Vote";
  if (phase === "awards") return "Awards";
  return "Ended";
}

function GroupBoard({ room, players }: { room: Room; players: ConnectedPlayer[] }) {
  const teams = Object.entries(room.teams ?? {});
  return (
    <div className="group-board" data-testid="group-board">
      {teams.map(([teamId, members], index) => {
        const startId = room.starts?.[teamId];
        const group = players.filter((player) => members[player.uid]);
        return (
          <section key={teamId} className="group-card">
            <h2>Group {index + 1}</h2>
            <p className="muted">{startId ? `Start at ${stationLabel(startId)}` : "Station TBD"}</p>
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
        <li key={player.uid} className="dossier">
          <img src={player.photo} alt="" />
          <p title={player.name}>{player.name}</p>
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
                      ? `${rowValue(row)} pts`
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
  const [showCodes, setShowCodes] = useState(false);
  const [awardStep, setAwardStep] = useState(0);
  const { room, error: roomError } = useRoom(code);
  const { stations, error: stationError } = useStationSecrets(code, true);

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
      color: { dark: "#1c130c", light: "#fff4e4" },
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
        <p className="brand">{GAME_TITLE}</p>
        <p className="role">Host TV</p>
        {emulatorMode ? <p className="badge">Local emulator</p> : null}
      </header>

      {error || roomError || stationError ? (
        <p className="banner" role="alert">{error || roomError || stationError}</p>
      ) : null}

      {!code ? <p className="status">Creating a room…</p> : null}

      {code ? (
        <>
          <section className="panel stage tv-stage">
            {phase === "lobby" ? (
              <>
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
              </>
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

            {phase === "dance" ? <p className="dance-call">Play the Sasha track, then tap Next.</p> : null}

            {phase === "reveal" ? (
              <div className="reveal-block">
                <p className="thank-you">{room?.reveal?.message ?? THANK_YOU_MESSAGE}</p>
                <h2>Double agents</h2>
                <DossierGrid players={doubles} />
              </div>
            ) : null}

            {phase === "awards" ? <PodiumReveal results={room?.results} step={awardStep} /> : null}

            {phase === "round2" && room?.teams ? (
              <GroupBoard room={room} players={players} />
            ) : null}

            {phase !== "reveal" && phase !== "awards" && phase !== "round2" ? (
              <>
                <div className="panel-head dossier-head">
                  <h2>Dossiers</h2>
                  <p className="count" data-testid="player-count">{players.length}</p>
                </div>
                <p className="muted">{liveCount} phones connected</p>
                <DossierGrid players={players} />
              </>
            ) : null}

            {phase === "round2" ? (
              <p className="muted">{liveCount} phones connected</p>
            ) : null}
          </section>

          <section className="panel host-controls">
            <p className="kicker">Laptop controls · hide before projecting if codes are open</p>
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
              <button
                type="button"
                className="secondary"
                data-testid="toggle-codes"
                onClick={() => setShowCodes((open) => !open)}
              >
                {showCodes ? "Hide station codes" : "Show station codes"}
              </button>
            </div>

            {showCodes ? (
              <div className="station-codes" data-testid="station-codes">
                <h2>Station codes</h2>
                <p className="muted">Write these on the 8 stations. Keep this panel off the TV.</p>
                <ul>
                  {STATION_IDS.map((stationId) => (
                    <li key={stationId}>
                      <span>{stationLabel(stationId)}</span>
                      <strong>{stations?.[stationId] ?? "····"}</strong>
                    </li>
                  ))}
                </ul>
              </div>
            ) : (
              <p className="muted">Station codes stay hidden until you tap Show station codes.</p>
            )}
          </section>
        </>
      ) : null}
    </main>
  );
}
