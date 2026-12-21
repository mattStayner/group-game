import { useEffect, useMemo, useRef, useState, type FormEvent } from "react";
import { useSearchParams } from "react-router-dom";
import { cleanPlayCode } from "../lib/codes";
import {
  COVER_NAMES,
  GAME_TITLE,
  NAME_MAX,
  STATION_IDS,
  VOTE_CATEGORIES,
} from "../lib/content";
import { auth, emulatorMode } from "../lib/firebase";
import { huntPickCount, stationLabel } from "../lib/game";
import { compressSelfie } from "../lib/photo";
import {
  describeError,
  joinRoom,
  readPlayerSession,
  registeredPlayers,
  resumeRoom,
  submitHuntGuesses,
  submitInterview,
  submitStation,
  submitVotes,
  type PlayerSession,
} from "../lib/rooms";
import { useAgentSecret, useRoom } from "../lib/useRoom";
import type { ConnectedPlayer, PlayerVotes, VoteCategory } from "../types";

function queryCode(params: URLSearchParams): string {
  return (params.get("room") ?? "").toUpperCase().replace(/[^A-Z]/g, "").slice(0, 4);
}

function DossierPick({
  players,
  selected,
  disabledUid,
  onPick,
}: {
  players: ConnectedPlayer[];
  selected: string[];
  disabledUid?: string;
  onPick: (uid: string) => void;
}) {
  return (
    <ul className="pick-grid">
      {players.map((player) => {
        const disabled = player.uid === disabledUid;
        const active = selected.includes(player.uid);
        return (
          <li key={player.uid}>
            <button
              type="button"
              className={active ? "pick active" : "pick"}
              disabled={disabled}
              onClick={() => onPick(player.uid)}
            >
              <img src={player.photo} alt="" />
              <span>{player.name}</span>
            </button>
          </li>
        );
      })}
    </ul>
  );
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
  const [photo, setPhoto] = useState<string | null>(null);
  const [showNames, setShowNames] = useState(false);
  const [showSelfiePrompt, setShowSelfiePrompt] = useState(false);
  const nameDialogRef = useRef<HTMLDialogElement>(null);
  const selfieDialogRef = useRef<HTMLDialogElement>(null);
  const selfieFromPrompt = useRef(false);
  const [session, setSession] = useState<PlayerSession | null>(null);
  const [booting, setBooting] = useState(resumeTarget !== null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [drafts, setDrafts] = useState<Record<string, string>>({});
  const [huntPicks, setHuntPicks] = useState<string[]>([]);
  const [votes, setVotes] = useState<PlayerVotes>({});
  const watchedCode = session?.code ?? (code.length === 4 ? code : null);
  const { room, error: roomError, ready } = useRoom(watchedCode);
  const uid = auth?.currentUser?.uid ?? null;
  const { secret, error: secretError } = useAgentSecret(session?.code ?? null, uid);

  useEffect(() => {
    document.title = `Play · ${GAME_TITLE}`;
  }, []);

  useEffect(() => {
    if (!resumeTarget) return undefined;
    let active = true;
    resumeRoom(resumeTarget.code, resumeTarget.name)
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

  async function register(nextPhoto: string | null) {
    setBusy(true);
    setError(null);
    try {
      setSession(await joinRoom(code, name, nextPhoto));
    } catch (err) {
      setError(describeError(err));
    } finally {
      setBusy(false);
    }
  }

  async function onSelfie(file: File | undefined) {
    if (!file) return;
    setBusy(true);
    setError(null);
    try {
      const nextPhoto = await compressSelfie(file);
      setPhoto(nextPhoto);
      if (selfieFromPrompt.current) {
        selfieFromPrompt.current = false;
        setShowSelfiePrompt(false);
        await register(nextPhoto);
        return;
      }
    } catch (err) {
      setError(describeError(err));
    } finally {
      setBusy(false);
    }
  }

  async function onSubmit(event: FormEvent) {
    event.preventDefault();
    if (!photo) {
      setShowSelfiePrompt(true);
      return;
    }
    await register(photo);
  }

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

  const me = uid && room?.players ? room.players[uid] : undefined;
  const players = registeredPlayers(room);
  const phase = room?.phase;
  const contacts = uid && room?.contacts ? room.contacts[uid] ?? {} : {};
  const huntNeeded = huntPickCount(players.length);
  const takenNames = useMemo(
    () => new Set(players.map((player) => player.name.toLowerCase())),
    [players],
  );

  useEffect(() => {
    const dialog = nameDialogRef.current;
    if (!dialog) return;
    if (showNames) {
      if (!dialog.open) dialog.showModal();
    } else if (dialog.open) {
      dialog.close();
    }
  }, [showNames]);

  useEffect(() => {
    const dialog = selfieDialogRef.current;
    if (!dialog) return;
    if (showSelfiePrompt) {
      if (!dialog.open) dialog.showModal();
    } else if (dialog.open) {
      dialog.close();
    }
  }, [showSelfiePrompt]);

  return (
    <main className="shell player-shell">
      <header className="topbar">
        <p className="brand">{GAME_TITLE}</p>
        <p className="role">Agent</p>
        {emulatorMode ? <p className="badge">Local emulator</p> : null}
      </header>

      {error || secretError || (session && roomError) ? (
        <p className="banner" role="alert">{error || secretError || roomError}</p>
      ) : null}

      {booting ? <p className="status">Rejoining…</p> : null}

      {!booting && !session ? (
        <form className="panel join-form" onSubmit={(event) => void onSubmit(event)}>
          <h1>Register</h1>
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
          <label htmlFor="display-name">Cover name</label>
          <input
            id="display-name"
            data-testid="name-input"
            value={name}
            autoComplete="nickname"
            maxLength={NAME_MAX}
            onChange={(event) => setName(event.target.value)}
          />
          <button type="button" className="name-hint" onClick={() => setShowNames(true)}>
            Help me think of a fun name
          </button>
          <dialog
            ref={nameDialogRef}
            className="name-dialog"
            aria-labelledby="name-dialog-title"
            onClose={() => setShowNames(false)}
            onClick={(event) => {
              if (event.target === nameDialogRef.current) setShowNames(false);
            }}
          >
            <h2 id="name-dialog-title">Pick a fun cover name</h2>
            <div className="name-picks">
              {COVER_NAMES.filter((option) => !takenNames.has(option.toLowerCase())).map((option) => (
                <button
                  key={option}
                  type="button"
                  className="secondary"
                  onClick={() => {
                    setName(option);
                    setShowNames(false);
                  }}
                >
                  {option}
                </button>
              ))}
            </div>
            <button type="button" className="secondary" onClick={() => setShowNames(false)}>
              Close
            </button>
          </dialog>
          <label htmlFor="selfie">Selfie</label>
          <input
            id="selfie"
            className="sr-only"
            data-testid="selfie-input"
            type="file"
            accept="image/*"
            capture="user"
            onChange={(event) => {
              const file = event.target.files?.[0];
              event.target.value = "";
              void onSelfie(file);
            }}
          />
          <label htmlFor="selfie" className="file-button">Take Selfie</label>
          {photo ? <img className="selfie-preview" src={photo} alt="Your selfie preview" /> : null}
          <dialog
            ref={selfieDialogRef}
            className="name-dialog selfie-dialog"
            aria-labelledby="selfie-dialog-title"
            onClose={() => {
              selfieFromPrompt.current = false;
              setShowSelfiePrompt(false);
            }}
            onClick={(event) => {
              if (event.target === selfieDialogRef.current) setShowSelfiePrompt(false);
            }}
          >
            <h2 id="selfie-dialog-title">Add a selfie if you can</h2>
            <p className="muted">
              A selfie helps other agents recognize you. If this device can take one, add it now. If not, you can register without it.
            </p>
            <div className="selfie-dialog-actions">
              <label
                htmlFor="selfie"
                className="file-button"
                onClick={() => {
                  selfieFromPrompt.current = true;
                }}
              >
                Take selfie
              </label>
              <button
                type="button"
                data-testid="skip-selfie"
                disabled={busy}
                onClick={() => {
                  selfieFromPrompt.current = false;
                  setShowSelfiePrompt(false);
                  void register(null);
                }}
              >
                Continue without selfie
              </button>
              <button
                type="button"
                className="secondary"
                onClick={() => setShowSelfiePrompt(false)}
              >
                Cancel
              </button>
            </div>
          </dialog>
          <button
            type="submit"
            data-testid="join"
            disabled={busy || code.length !== 4 || name.trim().length === 0}
          >
            {busy ? "Registering…" : "Register"}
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

      {session && room && me && phase === "lobby" ? (
        <section className="panel player-stage" data-testid="player-state">
          <p className="kicker">You're in</p>
          <img className="selfie-preview" src={me.photo} alt="" />
          <h1>{me.name}</h1>
          <p className="room-chip">{session.code}</p>
          <p className="code-chip" data-testid="agent-code">{secret?.code ?? "····"}</p>
          <p className="muted">Show this 4-letter code when another agent interviews you.</p>
          <p className="status" data-testid="player-prompt">Waiting for the host</p>
        </section>
      ) : null}

      {session && room && me && phase === "round1" ? (
        <section className="panel player-stage" data-testid="player-state">
          <p className="kicker">Round 1</p>
          <h1 data-testid="player-prompt">{room.prompt}</h1>
          <p className="code-chip">{secret?.code ?? "····"}</p>
          <ul className="mission-list">
            {Object.entries(contacts).map(([targetUid, icebreaker]) => {
              const target = players.find((player) => player.uid === targetUid);
              const done = Boolean(me.interviews?.[targetUid]);
              return (
                <li key={targetUid} className="mission">
                  {target ? <img src={target.photo} alt="" /> : null}
                  <div>
                    <p className="winner-name">{target?.name ?? "Unknown agent"}</p>
                    <p className="muted">{icebreaker}</p>
                    {done ? (
                      <p className="good">Code accepted</p>
                    ) : (
                      <form
                        className="code-form"
                        onSubmit={(event) => {
                          event.preventDefault();
                          void run(() => submitInterview(session.code, targetUid, drafts[targetUid] ?? ""));
                        }}
                      >
                        <input
                          value={drafts[targetUid] ?? ""}
                          maxLength={4}
                          autoCapitalize="characters"
                          placeholder="CODE"
                          onChange={(event) =>
                            setDrafts((current) => ({ ...current, [targetUid]: cleanPlayCode(event.target.value) }))
                          }
                        />
                        <button type="submit" disabled={busy || (drafts[targetUid] ?? "").length !== 4}>
                          Check
                        </button>
                      </form>
                    )}
                  </div>
                </li>
              );
            })}
          </ul>
        </section>
      ) : null}

      {session && room && me && phase === "round2" ? (
        <section className="panel player-stage" data-testid="player-state">
          <p className="kicker">Round 2</p>
          <h1 data-testid="player-prompt">{room.prompt}</h1>
          <ul className="mission-list">
            {STATION_IDS.map((stationId) => {
              const done = Boolean(me.stations?.[stationId]);
              return (
                <li key={stationId} className="mission">
                  <div>
                    <p className="winner-name">{stationLabel(stationId)}</p>
                    {done ? (
                      <p className="good">Station complete</p>
                    ) : (
                      <form
                        className="code-form"
                        onSubmit={(event) => {
                          event.preventDefault();
                          void run(() => submitStation(session.code, stationId, drafts[stationId] ?? ""));
                        }}
                      >
                        <input
                          value={drafts[stationId] ?? ""}
                          maxLength={4}
                          autoCapitalize="characters"
                          placeholder="CODE"
                          onChange={(event) =>
                            setDrafts((current) => ({ ...current, [stationId]: cleanPlayCode(event.target.value) }))
                          }
                        />
                        <button type="submit" disabled={busy || (drafts[stationId] ?? "").length !== 4}>
                          Check
                        </button>
                      </form>
                    )}
                  </div>
                </li>
              );
            })}
          </ul>
        </section>
      ) : null}

      {session && room && me && phase === "dance" ? (
        <section className="panel player-stage" data-testid="player-state">
          <p className="kicker">Sasha break</p>
          <h1 data-testid="player-prompt">{room.prompt}</h1>
        </section>
      ) : null}

      {session && room && me && phase === "round3" ? (
        <section className="panel player-stage" data-testid="player-state">
          <p className="kicker">Round 3</p>
          <h1 data-testid="player-prompt">{room.prompt}</h1>
          <p className="clue-card">{secret?.clue ?? "Waiting for your clue…"}</p>
          {secret?.role === "double" ? (
            <p className="muted">You are a double agent. Keep it quiet and muddy the clues.</p>
          ) : (
            <p className="muted">
              Share clues. Find the {huntNeeded === 1 ? "double agent" : `${huntNeeded} double agents`}.
            </p>
          )}
          <p>Pick {huntNeeded === 1 ? "1 suspect" : `${huntNeeded} suspects`}.</p>
          <DossierPick
            players={players}
            selected={huntPicks}
            disabledUid={uid ?? undefined}
            onPick={(picked) => {
              setHuntPicks((current) => {
                if (current.includes(picked)) return current.filter((item) => item !== picked);
                if (current.length >= huntNeeded) return current;
                return [...current, picked];
              });
            }}
          />
          <button
            type="button"
            disabled={busy || huntPicks.length !== huntNeeded}
            onClick={() => void run(() => submitHuntGuesses(session.code, huntPicks, players.length))}
          >
            {me.huntGuesses ? "Update guesses" : "Lock guesses"}
          </button>
        </section>
      ) : null}

      {session && room && me && (phase === "reveal" || phase === "parade") ? (
        <section className="panel player-stage" data-testid="player-state">
          <p className="kicker">{phase === "parade" ? "Parade" : "Reveal"}</p>
          <h1 data-testid="player-prompt">{room.prompt}</h1>
        </section>
      ) : null}

      {session && room && me && phase === "vote" ? (
        <section className="panel player-stage" data-testid="player-state">
          <p className="kicker">Vote</p>
          <h1 data-testid="player-prompt">{room.prompt}</h1>
          {VOTE_CATEGORIES.map((category) => (
            <div key={category.id} className="vote-block">
              <h2>{category.prompt}</h2>
              <DossierPick
                players={players}
                selected={votes[category.id] ? [votes[category.id] as string] : []}
                disabledUid={uid ?? undefined}
                onPick={(picked) => setVotes((current) => ({ ...current, [category.id]: picked }))}
              />
            </div>
          ))}
          <button
            type="button"
            disabled={busy || VOTE_CATEGORIES.some((category) => !votes[category.id as VoteCategory])}
            onClick={() => void run(() => submitVotes(session.code, votes))}
          >
            {me.votes ? "Update votes" : "Submit votes"}
          </button>
        </section>
      ) : null}

      {session && room && me && (phase === "awards" || phase === "ended") ? (
        <section className="panel player-stage" data-testid="player-state">
          <p className="kicker">{phase === "ended" ? "Ended" : "Awards"}</p>
          <h1 data-testid="player-prompt">{room.prompt}</h1>
          <p className="muted">Look at the TV for the winners.</p>
        </section>
      ) : null}
    </main>
  );
}
