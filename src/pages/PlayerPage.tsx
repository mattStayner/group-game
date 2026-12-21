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
import {
  foundTeammates,
  handshakeTarget,
  huntPickCount,
  pairFound,
  stationLabel,
  teamComplete,
  teamIdFor,
  teamMemberIds,
} from "../lib/game";
import { compressSelfie } from "../lib/photo";
import {
  askAgent,
  completeAsk,
  describeError,
  dismissReveal,
  joinRoom,
  readPlayerSession,
  registeredPlayers,
  respondToAsk,
  resumeRoom,
  submitHuntGuesses,
  submitStation,
  submitVotes,
  type PlayerSession,
} from "../lib/rooms";
import { useAgentSecret, useRoom } from "../lib/useRoom";
import type { ConnectedPlayer, PlayerVotes, Room, VoteCategory } from "../types";

function queryCode(params: URLSearchParams): string {
  return (params.get("room") ?? "").toUpperCase().replace(/[^A-Z]/g, "").slice(0, 4);
}

function VoteFlow({
  players,
  uid,
  votes,
  voteIndex,
  busy,
  alreadySubmitted,
  onPick,
  onBack,
  onForward,
  onSubmit,
}: {
  players: ConnectedPlayer[];
  uid: string | null;
  votes: PlayerVotes;
  voteIndex: number;
  busy: boolean;
  alreadySubmitted: boolean;
  onPick: (category: VoteCategory, picked: string) => void;
  onBack: () => void;
  onForward: () => void;
  onSubmit: () => void;
}) {
  const category = VOTE_CATEGORIES[Math.min(voteIndex, VOTE_CATEGORIES.length - 1)];
  const lastCategory = voteIndex >= VOTE_CATEGORIES.length - 1;
  const allVoted = VOTE_CATEGORIES.every((item) => Boolean(votes[item.id as VoteCategory]));
  const picked = votes[category.id];

  return (
    <>
      <p className="muted">
        {voteIndex + 1} of {VOTE_CATEGORIES.length}
      </p>
      <div className="vote-progress" aria-hidden="true">
        {VOTE_CATEGORIES.map((item, index) => (
          <span
            key={item.id}
            className={index === voteIndex ? "current" : votes[item.id] ? "done" : undefined}
          >
            {item.emoji}
          </span>
        ))}
      </div>
      <h1 data-testid="player-prompt">
        <span aria-hidden="true">{category.emoji} </span>
        {category.prompt}
      </h1>
      <div className="vote-block">
        <DossierPick
          players={players}
          selected={picked ? [picked] : []}
          disabledUid={uid ?? undefined}
          onPick={(next) => onPick(category.id, next)}
        />
      </div>
      {voteIndex > 0 ? (
        <button type="button" className="secondary" onClick={onBack}>
          Previous
        </button>
      ) : null}
      {!lastCategory && picked ? (
        <button type="button" className="secondary" onClick={onForward}>
          Next
        </button>
      ) : null}
      {lastCategory ? (
        <button type="button" disabled={busy || !allVoted} onClick={onSubmit}>
          {alreadySubmitted ? "Update votes" : "Submit votes"}
        </button>
      ) : null}
    </>
  );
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
              <span title={player.name}>{player.name}</span>
            </button>
          </li>
        );
      })}
    </ul>
  );
}

function GroupStart({
  room,
  uid,
  players,
}: {
  room: Room;
  uid: string | null;
  players: ConnectedPlayer[];
}) {
  const teamId = uid ? teamIdFor(room.teams, uid) : null;
  const startId = teamId ? room.starts?.[teamId] : undefined;
  const members = teamMemberIds(room.teams, teamId)
    .map((memberId) => players.find((player) => player.uid === memberId))
    .filter((player): player is ConnectedPlayer => Boolean(player));
  if (!teamId || !startId) return null;
  return (
    <div className="group-start" data-testid="group-start">
      <p className="done-card">Start at {stationLabel(startId)}</p>
      <p className="muted">Your group: {members.map((player) => player.name).join(", ")}</p>
    </div>
  );
}

function RoundOne({
  room,
  uid,
  players,
  asked,
  reveal,
  busy,
  onAsk,
  onRespond,
  onAnswered,
  onDismissReveal,
}: {
  room: Room;
  uid: string;
  players: ConnectedPlayer[];
  asked: Record<string, "ally" | "other">;
  reveal?: { target: string; ally: boolean };
  busy: boolean;
  onAsk: (targetUid: string) => Promise<void>;
  onRespond: (accept: boolean) => Promise<void>;
  onAnswered: () => Promise<void>;
  onDismissReveal: () => Promise<void>;
}) {
  const incoming = room.handshakes?.[uid];
  const outgoing = Object.entries(room.handshakes ?? {}).find(([, handshake]) => handshake.from === uid);
  const outgoingTarget = outgoing ? players.find((player) => player.uid === outgoing[0]) : undefined;
  const incomingFrom = incoming ? players.find((player) => player.uid === incoming.from) : undefined;
  const revealTarget = reveal ? players.find((player) => player.uid === reveal.target) : undefined;
  const teamId = teamIdFor(room.teams, uid);
  const done = teamComplete(room, teamId);
  const found = foundTeammates(room, uid);
  const locked = Boolean(handshakeTarget(room, uid) || room.active?.[uid]);
  const incomingDialog = useRef<HTMLDialogElement>(null);
  const questionDialog = useRef<HTMLDialogElement>(null);
  const revealDialog = useRef<HTMLDialogElement>(null);

  useEffect(() => {
    const dialog = incomingDialog.current;
    if (!dialog) return;
    if (incoming?.status === "pending") {
      if (!dialog.open) dialog.showModal();
    } else if (dialog.open) {
      dialog.close();
    }
  }, [incoming?.status]);

  useEffect(() => {
    const dialog = questionDialog.current;
    if (!dialog) return;
    if (outgoing?.[1].status === "accepted") {
      if (!dialog.open) dialog.showModal();
    } else if (dialog.open) {
      dialog.close();
    }
  }, [outgoing?.[1].status]);

  useEffect(() => {
    const dialog = revealDialog.current;
    if (!dialog) return;
    if (reveal) {
      if (!dialog.open) dialog.showModal();
    } else if (dialog.open) {
      dialog.close();
    }
  }, [reveal]);

  return (
    <section className="panel player-stage" data-testid="player-state">
      <p className="kicker">Round 1</p>
      {done ? (
        <>
          <h1 data-testid="player-prompt">Mission accomplished</h1>
          <p className="done-card">Your team found every comrade.</p>
          <p className="muted">Keep helping other agents if they ask. Wait for the host.</p>
        </>
      ) : (
        <>
          <h1 data-testid="player-prompt">{room.prompt}</h1>
          <p className="muted">
            {found.length === 0
              ? "Ask anyone a question. After they answer, you will learn if they are on your team."
              : `Comrades found: ${found.length}`}
          </p>
        </>
      )}

      {incoming?.status === "accepted" ? (
        <p className="done-card">Answer {incomingFrom?.name ?? "the other agent"}'s question out loud.</p>
      ) : null}
      {outgoing?.[1].status === "pending" ? (
        <p className="muted">Waiting for {outgoingTarget?.name ?? "that agent"} to accept.</p>
      ) : null}

      <ul className="mission-list">
        {players
          .filter((player) => player.uid !== uid)
          .map((player) => {
            const teammate = pairFound(room, uid, player.uid);
            const alreadyAsked = Boolean(asked[player.uid]);
            const targetBusy = Boolean(handshakeTarget(room, player.uid) || room.active?.[player.uid]);
            return (
              <li key={player.uid} className="mission">
                <img src={player.photo} alt="" />
                <div>
                  <p className="winner-name">{player.name}</p>
                  {teammate ? (
                    <p className="good">Comrade found</p>
                  ) : alreadyAsked ? (
                    <p className="muted">Asked</p>
                  ) : (
                    <button
                      type="button"
                      data-testid={`ask-${player.uid}`}
                      disabled={busy || locked || targetBusy}
                      onClick={() => void onAsk(player.uid)}
                    >
                      ASK
                    </button>
                  )}
                </div>
              </li>
            );
          })}
      </ul>

      <dialog
        ref={incomingDialog}
        className="name-dialog"
        aria-labelledby="incoming-ask-title"
        onCancel={(event) => event.preventDefault()}
      >
        <h2 id="incoming-ask-title">{incomingFrom?.name ?? "An agent"} wants to ask you a question.</h2>
        <div className="dialog-actions">
          <button type="button" data-testid="accept-ask" disabled={busy} onClick={() => void onRespond(true)}>
            Accept
          </button>
          <button
            type="button"
            className="secondary"
            data-testid="reject-ask"
            disabled={busy}
            onClick={() => void onRespond(false)}
          >
            Reject
          </button>
        </div>
      </dialog>

      <dialog
        ref={questionDialog}
        className="name-dialog"
        aria-labelledby="question-title"
        onCancel={(event) => event.preventDefault()}
      >
        <h2 id="question-title">Ask {outgoingTarget?.name ?? "them"}</h2>
        <p className="clue-card">{outgoing?.[1].question}</p>
        <div className="dialog-actions">
          <button type="button" data-testid="mark-answered" disabled={busy} onClick={() => void onAnswered()}>
            ANSWERED
          </button>
        </div>
      </dialog>

      <dialog
        ref={revealDialog}
        className="name-dialog"
        aria-labelledby="reveal-title"
        onCancel={(event) => event.preventDefault()}
      >
        <h2 id="reveal-title">{reveal?.ally ? "Comrade found!" : "This might be a double-agent."}</h2>
        <p className={reveal?.ally ? "done-card" : "clue-card"}>
          {reveal?.ally
            ? `${revealTarget?.name ?? "That agent"} is on your team.`
            : "Get out of there quick."}
        </p>
        <div className="dialog-actions">
          <button type="button" data-testid="dismiss-reveal" disabled={busy} onClick={() => void onDismissReveal()}>
            Continue
          </button>
        </div>
      </dialog>
    </section>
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
  const [voteIndex, setVoteIndex] = useState(0);
  const voteAdvanceTimer = useRef<number | null>(null);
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

  useEffect(() => {
    return () => {
      if (voteAdvanceTimer.current) window.clearTimeout(voteAdvanceTimer.current);
    };
  }, []);

  useEffect(() => {
    if (phase !== "vote") {
      if (voteAdvanceTimer.current) window.clearTimeout(voteAdvanceTimer.current);
      setVoteIndex(0);
      return;
    }
    const submitted = me?.votes;
    if (submitted) {
      setVotes((current) => (Object.keys(current).length > 0 ? current : submitted));
    }
  }, [phase, me?.votes]);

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
          <p className="status" data-testid="player-prompt">Waiting for the host</p>
        </section>
      ) : null}

      {session && room && me && uid && phase === "round1" ? (
        <RoundOne
          room={room}
          uid={uid}
          players={players}
          asked={me.asked ?? {}}
          reveal={me.reveal}
          busy={busy}
          onAsk={(targetUid) => run(() => askAgent(session.code, targetUid))}
          onRespond={(accept) => run(() => respondToAsk(session.code, accept))}
          onAnswered={() => run(() => completeAsk(session.code))}
          onDismissReveal={() => run(() => dismissReveal(session.code))}
        />
      ) : null}

      {session && room && me && phase === "round2" ? (
        <section className="panel player-stage" data-testid="player-state">
          <p className="kicker">Round 2</p>
          <h1 data-testid="player-prompt">{room.prompt}</h1>
          <GroupStart room={room} uid={uid} players={players} />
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
          <VoteFlow
            players={players}
            uid={uid}
            votes={votes}
            voteIndex={voteIndex}
            busy={busy}
            alreadySubmitted={Boolean(me.votes)}
            onPick={(category, picked) => {
              setVotes((current) => ({ ...current, [category]: picked }));
              if (voteIndex >= VOTE_CATEGORIES.length - 1) return;
              if (voteAdvanceTimer.current) window.clearTimeout(voteAdvanceTimer.current);
              const from = voteIndex;
              voteAdvanceTimer.current = window.setTimeout(() => {
                setVoteIndex((current) => (current === from ? Math.min(current + 1, VOTE_CATEGORIES.length - 1) : current));
              }, 420);
            }}
            onBack={() => {
              if (voteAdvanceTimer.current) window.clearTimeout(voteAdvanceTimer.current);
              setVoteIndex((current) => Math.max(0, current - 1));
            }}
            onForward={() => {
              if (voteAdvanceTimer.current) window.clearTimeout(voteAdvanceTimer.current);
              setVoteIndex((current) => Math.min(current + 1, VOTE_CATEGORIES.length - 1));
            }}
            onSubmit={() => void run(() => submitVotes(session.code, votes))}
          />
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
