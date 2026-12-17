import { useEffect, useState } from "react";
import QRCode from "qrcode";
import { emulatorMode } from "../lib/firebase";
import {
  claimHostRoom,
  connectedPlayers,
  createFreshRoom,
  describeError,
  endRoom,
  nextRound,
  startRound,
} from "../lib/rooms";
import { useRoom } from "../lib/useRoom";

export function HostPage() {
  const [code, setCode] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [copied, setCopied] = useState(false);
  const [qrUrl, setQrUrl] = useState<string | null>(null);
  const { room, error: roomError } = useRoom(code);

  useEffect(() => {
    document.title = "Host · Party Game";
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

  const players = connectedPlayers(room);
  const phase = room?.phase ?? "lobby";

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
    <main className="shell">
      <header className="topbar">
        <p className="brand">Party Game</p>
        <p className="role">Host</p>
        {emulatorMode ? <p className="badge">Local emulator</p> : null}
      </header>

      {error || roomError ? <p className="banner" role="alert">{error || roomError}</p> : null}

      {!code ? <p className="status">Creating a room…</p> : null}

      {code ? (
        <div className="host-grid">
          <section className="panel stage">
            <p className="kicker">Room code</p>
            <h1 className="room-code" data-testid="room-code">{code}</h1>
            <p className="join-line">
              Players open{" "}
              <a href={joinUrl}>{joinUrl.replace(/^https?:\/\//, "")}</a>
            </p>
            <div className="row">
              <button type="button" className="secondary" onClick={() => void copyLink()}>
                {copied ? "Copied" : "Copy join link"}
              </button>
            </div>
            {qrUrl ? <img className="qr" src={qrUrl} alt={`QR code to join room ${code}`} /> : null}
          </section>

          <section className="panel">
            <div className="panel-head">
              <h2>Players</h2>
              <p className="count" data-testid="player-count">{players.length}</p>
            </div>
            {players.length === 0 ? <p className="muted">Waiting for players.</p> : null}
            <ul className="player-list" data-testid="player-list">
              {players.map((player) => (
                <li key={player.uid}>{player.name}</li>
              ))}
            </ul>

            <p className="phase" data-testid="host-phase">
              {phase === "round" ? `Round ${room?.round ?? 0}` : phase === "ended" ? "Ended" : "Lobby"}
            </p>
            <p className="prompt" data-testid="host-prompt">{room?.prompt ?? "Waiting for the host"}</p>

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
                disabled={busy || phase !== "round"}
                onClick={() => void run(() => nextRound(code, room?.round ?? 0))}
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
          </section>
        </div>
      ) : null}
    </main>
  );
}
