import { useEffect, useState, type FormEvent } from "react";
import { useSearchParams } from "react-router-dom";
import { auth, emulatorMode } from "../lib/firebase";
import {
  describeError,
  joinRoom,
  readPlayerSession,
  type PlayerSession,
} from "../lib/rooms";
import { useRoom } from "../lib/useRoom";

function queryCode(params: URLSearchParams): string {
  return (params.get("room") ?? "").toUpperCase().replace(/[^A-Z]/g, "").slice(0, 4);
}

export function PlayerPage() {
  const [params] = useSearchParams();
  const [resumeTarget] = useState(() => {
    const preset = queryCode(params);
    const existing = readPlayerSession();
    if (existing && (!preset || preset === existing.code)) return existing;
    return null;
  });
  const [code, setCode] = useState(() => queryCode(params) || readPlayerSession()?.code || "");
  const [name, setName] = useState(() => readPlayerSession()?.name ?? "");
  const [session, setSession] = useState<PlayerSession | null>(null);
  const [booting, setBooting] = useState(resumeTarget !== null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const { room, error: roomError, ready } = useRoom(session?.code ?? null);

  useEffect(() => {
    document.title = "Play · Party Game";
  }, []);

  useEffect(() => {
    if (!resumeTarget) return undefined;
    let active = true;
    joinRoom(resumeTarget.code, resumeTarget.name)
      .then((next) => {
        if (active) setSession(next);
      })
      .catch((err: unknown) => {
        if (!active) return;
        sessionStorage.removeItem("party.player");
        setError(describeError(err));
      })
      .finally(() => {
        if (active) setBooting(false);
      });
    return () => {
      active = false;
    };
  }, [resumeTarget]);

  async function onSubmit(event: FormEvent) {
    event.preventDefault();
    setBusy(true);
    setError(null);
    try {
      setSession(await joinRoom(code, name));
    } catch (err) {
      setError(describeError(err));
    } finally {
      setBusy(false);
    }
  }

  const uid = auth?.currentUser?.uid;
  const me = uid && room?.players ? room.players[uid] : undefined;
  const phase = room?.phase;

  return (
    <main className="shell player-shell">
      <header className="topbar">
        <p className="brand">Party Game</p>
        <p className="role">Player</p>
        {emulatorMode ? <p className="badge">Local emulator</p> : null}
      </header>

      {error || roomError ? <p className="banner" role="alert">{error || roomError}</p> : null}

      {booting ? <p className="status">Rejoining…</p> : null}

      {!booting && !session ? (
        <form className="panel join-form" onSubmit={(event) => void onSubmit(event)}>
          <h1>Join a room</h1>
          <label htmlFor="room-code">Room code</label>
          <input
            id="room-code"
            data-testid="code-input"
            value={code}
            autoCapitalize="characters"
            autoComplete="off"
            spellCheck={false}
            maxLength={4}
            onChange={(event) => setCode(event.target.value.toUpperCase().replace(/[^A-Z]/g, "").slice(0, 4))}
          />
          <label htmlFor="display-name">Display name</label>
          <input
            id="display-name"
            data-testid="name-input"
            value={name}
            autoComplete="nickname"
            maxLength={24}
            onChange={(event) => setName(event.target.value)}
          />
          <button type="submit" data-testid="join" disabled={busy || code.length !== 4 || name.trim().length === 0}>
            {busy ? "Joining…" : "Join"}
          </button>
        </form>
      ) : null}

      {session && !ready ? <p className="status">Connecting…</p> : null}

      {session && ready && !room ? (
        <section className="panel">
          <h1>Room closed</h1>
          <p className="muted">Ask the host for a new code.</p>
        </section>
      ) : null}

      {session && room && phase === "lobby" ? (
        <section className="panel player-stage" data-testid="player-state">
          <p className="kicker">You're in</p>
          <h1>{me?.name ?? session.name}</h1>
          <p className="room-chip">{session.code}</p>
          <p className="status" data-testid="player-prompt">Waiting for the host</p>
        </section>
      ) : null}

      {session && room && phase === "round" ? (
        <section className="panel player-stage" data-testid="player-state">
          <p className="kicker">Round {room.round}</p>
          <h1 data-testid="player-prompt">{room.prompt}</h1>
        </section>
      ) : null}

      {session && room && phase === "ended" ? (
        <section className="panel player-stage" data-testid="player-state">
          <p className="kicker">Ended</p>
          <h1 data-testid="player-prompt">{room.prompt}</h1>
        </section>
      ) : null}
    </main>
  );
}
