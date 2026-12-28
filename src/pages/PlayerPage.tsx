import { useEffect, useMemo, useRef, useState, type FormEvent } from "react";
import { useSearchParams } from "react-router-dom";
import { DollNest } from "../components/DollNest";
import { Matryoshka } from "../components/Matryoshka";
import { NameAutocomplete } from "../components/NameAutocomplete";
import {
  DANCE_PARTNER_MAX,
  DANCE_SELECT_PROMPT,
  GAME_TITLE,
  HUNT_VOTE,
  huntCountLine,
  huntNamePrompt,
  ROUND2_GAMES,
  VOTE_CATEGORIES,
  VOTE_STEPS,
} from "../lib/content";
import { auth, emulatorMode } from "../lib/firebase";
import {
  bothAnswered,
  canonicalBookName,
  contacted,
  currentPictionaryIndex,
  currentRound2Game,
  danceMatched,
  groupNumberFor,
  handshakeTarget,
  huntPickCount,
  pictionaryRoundCount,
  sameTeam,
  teamIdFor,
  teamMemberIds,
} from "../lib/game";
import { compressSelfie } from "../lib/photo";
import {
  askAgent,
  cancelAsk,
  clearPlayerSession,
  completeAsk,
  confirmAnswer,
  describeError,
  dismissIntel,
  joinRoom,
  leaveAsk,
  markPlayerOnline,
  readPlayerSession,
  recordContactIntel,
  recordDanceIntel,
  registeredPlayers,
  respondToAsk,
  resumeIfRegistered,
  resumeRoom,
  watchPlayerPresence,
  setDanceMark,
  submitHuntGuesses,
  submitVotes,
  type PlayerSession,
} from "../lib/rooms";
import { useAgentSecret, useRoom } from "../lib/useRoom";
import type { AgentRole, AgentSecret, ConnectedPlayer, PlayerVotes, Room, VoteCategory } from "../types";

function queryCode(params: URLSearchParams): string {
  return (params.get("room") ?? "").toUpperCase().replace(/[^A-Z]/g, "").slice(0, 4);
}

function VoteFlow({
  players,
  uid,
  votes,
  voteIndex,
  busy,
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
        {voteIndex + 1} of {VOTE_STEPS}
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
        <span>{HUNT_VOTE.emoji}</span>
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
        <button type="button" data-testid="submit-votes" disabled={busy || !allVoted} onClick={onSubmit}>
          Submit votes
        </button>
      ) : null}
    </>
  );
}

type PickStatus = { label: string; tone: "waiting" | "spy" | "double" };

function HuntFlow({
  players,
  doubleCount,
  huntIndex,
  huntPicks,
  busy,
  onPick,
  onBack,
  onForward,
  onSubmit,
}: {
  players: ConnectedPlayer[];
  doubleCount: number;
  huntIndex: number;
  huntPicks: string[];
  busy: boolean;
  onPick: (picked: string) => void;
  onBack: () => void;
  onForward: () => void;
  onSubmit: () => void;
}) {
  const needed = huntPickCount(doubleCount, players.length);
  const lastVote = huntIndex >= needed - 1;
  const picked = huntPicks[huntIndex];
  const allPicked = huntPicks.filter(Boolean).length === needed;
  const taken = huntPicks.filter((uid, index) => Boolean(uid) && index !== huntIndex);

  return (
    <>
      <p className="muted">
        {needed === 1 ? "Double agent" : `Double agent ${huntIndex + 1} of ${needed}`}
      </p>
      <div className="vote-progress" aria-hidden="true">
        {VOTE_CATEGORIES.map((item) => (
          <span key={item.id} className="done">
            {item.emoji}
          </span>
        ))}
        <span className="current">{HUNT_VOTE.emoji}</span>
      </div>
      <h1 data-testid="player-prompt">{huntCountLine(needed)}</h1>
      <p className="muted" data-testid="hunt-vote-prompt">
        {huntNamePrompt(needed, huntIndex)}
      </p>
      <DossierPick
        players={players}
        selected={picked ? [picked] : []}
        disabledUids={taken}
        onPick={onPick}
      />
      {huntIndex > 0 ? (
        <button type="button" className="secondary" onClick={onBack}>
          Previous
        </button>
      ) : null}
      {!lastVote && picked ? (
        <button type="button" className="secondary" onClick={onForward}>
          Next
        </button>
      ) : null}
      {lastVote ? (
        <button
          type="button"
          data-testid="lock-guesses"
          disabled={busy || !allPicked}
          onClick={onSubmit}
        >
          Lock guesses
        </button>
      ) : null}
    </>
  );
}

function DossierPick({
  players,
  selected,
  disabledUid,
  disabledUids,
  statusFor,
  onPick,
}: {
  players: ConnectedPlayer[];
  selected: string[];
  disabledUid?: string;
  disabledUids?: string[];
  statusFor?: (uid: string) => PickStatus | null;
  onPick: (uid: string) => void;
}) {
  return (
    <ul className="pick-grid">
      {players.map((player) => {
        const disabled = player.uid === disabledUid || Boolean(disabledUids?.includes(player.uid));
        const active = selected.includes(player.uid);
        const status = active ? statusFor?.(player.uid) : null;
        return (
          <li key={player.uid}>
            <button
              type="button"
              className={active ? "pick active" : "pick"}
              disabled={disabled}
              aria-pressed={active}
              onClick={() => onPick(player.uid)}
            >
              <img src={player.photo} alt="" />
              <span title={player.name}>{player.name}</span>
              {status ? (
                <small className={`pick-status ${status.tone}`} data-testid={`pick-status-${player.uid}`}>
                  {status.label}
                </small>
              ) : null}
            </button>
          </li>
        );
      })}
    </ul>
  );
}

function GroupCard({
  room,
  uid,
  players,
}: {
  room: Room;
  uid: string | null;
  players: ConnectedPlayer[];
}) {
  const teamId = uid ? teamIdFor(room.teams, uid) : null;
  const members = teamMemberIds(room.teams, teamId)
    .map((memberId) => players.find((player) => player.uid === memberId))
    .filter((player): player is ConnectedPlayer => Boolean(player));
  if (!teamId) return null;
  const groupNumber = Number(teamId.replace("t", ""));
  return (
    <div className="group-start" data-testid="group-start">
      <p className="done-card">You are in Group {groupNumber}</p>
      <p className="muted">Your group: {members.map((player) => player.name).join(", ")}</p>
    </div>
  );
}

function teamStatusLabel(room: Room, uid: string | null, targetUid: string): string | null {
  if (!uid || !room.teams) return null;
  const groupNumber = groupNumberFor(room.teams, targetUid);
  if (groupNumber === null) return null;
  return sameTeam(room.teams, uid, targetUid)
    ? `On your team · Group ${groupNumber}`
    : `Not on your team · Group ${groupNumber}`;
}

function IntelDialog({
  secret,
  players,
  room,
  uid,
  busy,
  onDismiss,
}: {
  secret: AgentSecret | null;
  players: ConnectedPlayer[];
  room: Room;
  uid: string | null;
  busy: boolean;
  onDismiss: () => Promise<void>;
}) {
  const dialogRef = useRef<HTMLDialogElement>(null);
  const pending = secret?.pendingIntel;
  const names = (pending?.names ? Object.keys(pending.names) : pending?.target ? [pending.target] : [])
    .filter((targetUid) => targetUid !== uid);

  useEffect(() => {
    const dialog = dialogRef.current;
    if (!dialog) return;
    if (pending) {
      if (!dialog.open) dialog.showModal();
    } else if (dialog.open) {
      dialog.close();
    }
  }, [pending]);

  return (
    <dialog
      ref={dialogRef}
      className="name-dialog"
      aria-labelledby="intel-title"
      onCancel={(event) => event.preventDefault()}
    >
      <h2 id="intel-title">{pending?.kind === "loyal" ? "Loyal agent intel" : "File updated"}</h2>
      {pending?.kind === "loyal" ? (
        <p className="done-card">
          Mark these loyal agents in your book:{" "}
          {names.map((uid) => players.find((player) => player.uid === uid)?.name ?? "Unknown").join(", ")}
        </p>
      ) : (
        <ul className="intel-list">
          {names.map((targetUid) => {
            const player = players.find((item) => item.uid === targetUid);
            const role = secret?.checks?.[targetUid] ?? pending?.role;
            const teamLabel = teamStatusLabel(room, uid, targetUid);
            return (
              <li key={targetUid}>
                <strong>{player?.name ?? "That agent"}</strong>
                {": "}
                {role === "double" ? "double agent" : "loyal spy"}
                {teamLabel ? <p className="muted">{teamLabel}</p> : null}
              </li>
            );
          })}
        </ul>
      )}
      <p className="muted">Write it in your book with the spy pen, then continue.</p>
      <div className="dialog-actions">
        <button type="button" data-testid="dismiss-intel" disabled={busy} onClick={() => void onDismiss()}>
          Continue
        </button>
      </div>
    </dialog>
  );
}

function AskPortrait({ player }: { player?: ConnectedPlayer }) {
  if (!player?.photo) return null;
  return <img className="ask-photo" src={player.photo} alt="" data-testid="ask-photo" />;
}

function RoundOne({
  room,
  uid,
  players,
  asked,
  checks,
  holdIncoming,
  busy,
  onAsk,
  onCancel,
  onRespond,
  onAnswered,
  onLeave,
}: {
  room: Room;
  uid: string;
  players: ConnectedPlayer[];
  asked: Record<string, true>;
  checks: Record<string, AgentRole>;
  holdIncoming: boolean;
  busy: boolean;
  onAsk: (targetUid: string) => Promise<void>;
  onCancel: () => Promise<void>;
  onRespond: (accept: boolean) => Promise<void>;
  onAnswered: () => Promise<void>;
  onLeave: () => Promise<void>;
}) {
  const incoming = room.handshakes?.[uid];
  const outgoing = Object.entries(room.handshakes ?? {}).find(([, handshake]) => handshake.from === uid);
  const outgoingTarget = outgoing ? players.find((player) => player.uid === outgoing[0]) : undefined;
  const incomingFrom = incoming ? players.find((player) => player.uid === incoming.from) : undefined;
  const locked = Boolean(handshakeTarget(room, uid) || room.active?.[uid]);
  const incomingDialog = useRef<HTMLDialogElement>(null);
  const questionDialog = useRef<HTMLDialogElement>(null);
  const conversation =
    incoming?.status === "accepted" ? incoming : outgoing?.[1].status === "accepted" ? outgoing[1] : undefined;
  const partnerUid = conversation ? (conversation.from === uid ? outgoing?.[0] : conversation.from) : undefined;
  const partner = players.find((player) => player.uid === partnerUid);
  const partnerName = partner?.name ?? "them";
  const talking = Boolean(conversation);
  const confirmed = Boolean(conversation?.answered?.[uid]);
  const partnerConfirmed = Boolean(partnerUid && conversation?.answered?.[partnerUid]);
  const showIncoming = incoming?.status === "pending" && !holdIncoming;
  const clockRunning = Boolean(room.timer?.running);
  const [confirmLeave, setConfirmLeave] = useState(false);

  useEffect(() => {
    const dialog = incomingDialog.current;
    if (!dialog) return;
    if (showIncoming) {
      if (!dialog.open) dialog.showModal();
    } else if (dialog.open) {
      dialog.close();
    }
  }, [showIncoming]);

  useEffect(() => {
    const dialog = questionDialog.current;
    if (!dialog) return;
    if (talking) {
      if (!dialog.open) dialog.showModal();
    } else {
      setConfirmLeave(false);
      if (dialog.open) dialog.close();
    }
  }, [talking]);

  return (
    <>
      {talking ? null : (
        <>
          <h1 data-testid="player-prompt">Pick a spy to talk to.</h1>
          {clockRunning ? null : (
            <p className="muted" data-testid="clock-wait">Wait for the clock.</p>
          )}

          {outgoing?.[1].status === "pending" ? (
            <>
              <p className="muted">Waiting for {outgoingTarget?.name ?? "that agent"} to accept.</p>
              <button type="button" className="secondary" data-testid="cancel-ask" disabled={busy} onClick={() => void onCancel()}>
                Cancel
              </button>
            </>
          ) : null}

          <ul className="mission-list">
            {players
              .filter((player) => player.uid !== uid)
              .map((player) => {
                const alreadyAsked = Boolean(asked[player.uid] || contacted(room, uid, player.uid));
                const targetBusy = Boolean(handshakeTarget(room, player.uid) || room.active?.[player.uid]);
                const role = alreadyAsked ? checks[player.uid] : undefined;
                const teamLabel = role ? teamStatusLabel(room, uid, player.uid) : null;
                return (
                  <li key={player.uid} className="mission">
                    <img src={player.photo} alt="" />
                    <div>
                      <p className="winner-name">{player.name}</p>
                      {alreadyAsked ? (
                        <>
                          <p className="muted">Checked</p>
                          {role ? (
                            <small
                              className={`pick-status ${role === "double" ? "double" : "spy"}`}
                              data-testid={`check-status-${player.uid}`}
                            >
                              {role === "double" ? "Double agent" : "Loyal spy"}
                            </small>
                          ) : null}
                          {teamLabel ? <p className="muted">{teamLabel}</p> : null}
                        </>
                      ) : (
                        <button
                          type="button"
                          data-testid={`ask-${player.uid}`}
                          disabled={busy || locked || targetBusy || !clockRunning}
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
        </>
      )}

      <dialog
        ref={incomingDialog}
        className="name-dialog"
        aria-labelledby="incoming-ask-title"
        onCancel={(event) => event.preventDefault()}
      >
        <AskPortrait player={incomingFrom} />
        <h2 id="incoming-ask-title">{incomingFrom?.name ?? "An agent"} wants to talk with you.</h2>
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
        aria-labelledby={confirmLeave ? "leave-ask-title" : "question-title"}
        onCancel={(event) => {
          event.preventDefault();
          setConfirmLeave(true);
        }}
      >
        {confirmLeave ? (
          <>
            <h2 id="leave-ask-title">Leave this conversation?</h2>
            <p className="muted">You can talk to them later.</p>
            <div className="dialog-actions">
              <button
                type="button"
                data-testid="confirm-leave-ask"
                disabled={busy}
                onClick={() => void onLeave()}
              >
                Leave
              </button>
              <button
                type="button"
                className="secondary"
                data-testid="stay-in-ask"
                disabled={busy}
                onClick={() => setConfirmLeave(false)}
              >
                Stay
              </button>
            </div>
          </>
        ) : (
          <>
            <AskPortrait player={partner} />
            <div className="dialog-head">
              <h2 id="question-title">Talk with {partnerName}</h2>
              <button
                type="button"
                className="dialog-close"
                data-testid="leave-ask"
                aria-label="Leave this conversation"
                disabled={busy}
                onClick={() => setConfirmLeave(true)}
              >
                ×
              </button>
            </div>
            <p className="clue-card" data-testid="ask-question">{conversation?.question}</p>
            {confirmed ? (
              <p className="muted" data-testid="answer-wait">
                {partnerConfirmed
                  ? "Finishing up…"
                  : `Waiting for ${partnerName} to confirm your answer.`}
              </p>
            ) : (
              <>
                <p className="muted">
                  {partnerConfirmed
                    ? `${partner?.name ?? "They"} confirmed your answer. Confirm theirs once they've answered.`
                    : `Both of you answer out loud. Tap once ${partnerName} has answered.`}
                </p>
                <div className="dialog-actions">
                  <button type="button" data-testid="mark-answered" disabled={busy} onClick={() => void onAnswered()}>
                    THEY ANSWERED
                  </button>
                </div>
              </>
            )}
          </>
        )}
      </dialog>
    </>
  );
}

export function PlayerPage() {
  const [params] = useSearchParams();
  const [code, setCode] = useState(() => queryCode(params) || readPlayerSession()?.code || "");
  const [name, setName] = useState(() => readPlayerSession()?.name ?? "");
  const [photo, setPhoto] = useState<string | null>(null);
  const [showSelfiePrompt, setShowSelfiePrompt] = useState(false);
  const selfieDialogRef = useRef<HTMLDialogElement>(null);
  const selfieFromPrompt = useRef(false);
  const [session, setSession] = useState<PlayerSession | null>(null);
  const [booting, setBooting] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [huntPicks, setHuntPicks] = useState<string[]>([]);
  const [huntIndex, setHuntIndex] = useState(0);
  const danceQueue = useRef<Promise<void>>(Promise.resolve());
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
    let active = true;
    const preset = queryCode(params);
    const saved = readPlayerSession();
    const roomCode = preset || saved?.code || "";
    if (!roomCode) {
      setBooting(false);
      return undefined;
    }
    (async () => {
      try {
        const resumed = await resumeIfRegistered(roomCode);
        if (!active) return;
        if (resumed) {
          setSession(resumed);
          setCode(resumed.code);
          setName(resumed.name);
          return;
        }
        if (saved && saved.code === roomCode) {
          const next = await resumeRoom(saved.code, saved.name);
          if (active) setSession(next);
        }
      } catch (err: unknown) {
        if (!active) return;
        clearPlayerSession();
        setError(describeError(err));
      } finally {
        if (active) setBooting(false);
      }
    })();
    return () => {
      active = false;
    };
  }, [params]);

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
  const huntNeeded = huntPickCount(room?.doubleCount, players.length);
  const takenNames = useMemo(
    () => new Set(players.map((player) => player.name.toLowerCase())),
    [players],
  );
  const game = room ? currentRound2Game(room) : null;
  const dancePicks = Object.keys(me?.danceMarks ?? {});

  function toggleDanceMark(roomCode: string, picked: string) {
    const marked = !me?.danceMarks?.[picked];
    if (marked && dancePicks.length >= DANCE_PARTNER_MAX) return;
    setError(null);
    danceQueue.current = danceQueue.current
      .then(() => setDanceMark(roomCode, picked, marked))
      .catch((err: unknown) => setError(describeError(err)));
  }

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

  const voteStage =
    phase !== "vote" ? null : me?.huntGuesses ? "done" : me?.votes ? "hunt" : "categories";

  useEffect(() => {
    if (phase !== "vote") {
      if (voteAdvanceTimer.current) window.clearTimeout(voteAdvanceTimer.current);
      setVoteIndex(0);
      setHuntIndex(0);
      setHuntPicks([]);
    }
  }, [phase]);

  useEffect(() => {
    if (voteStage === "hunt" || voteStage === "done") window.scrollTo(0, 0);
  }, [voteStage]);

  const finishedAsk =
    phase === "round1" && uid
      ? Object.entries(room?.handshakes ?? {}).find(
          ([askeeUid, handshake]) => (askeeUid === uid || handshake.from === uid) && bothAnswered(handshake, askeeUid),
        )
      : undefined;
  const finishedAskee = finishedAsk?.[0];
  const finishedAt = finishedAsk?.[1].createdAt;
  const roomCode = session?.code;

  useEffect(() => {
    if (!roomCode || !finishedAskee) return undefined;
    // The asker finishes right away; the askee is the fallback if the asker's phone is asleep.
    const timer = window.setTimeout(
      () => {
        void completeAsk(roomCode, finishedAskee).catch((err: unknown) => setError(describeError(err)));
      },
      finishedAskee === uid ? 3000 : 0,
    );
    return () => window.clearTimeout(timer);
  }, [roomCode, finishedAskee, finishedAt, uid]);

  useEffect(() => {
    if (!session || !room || !uid || phase !== "round1") return;
    const pending = players
      .filter((player) => player.uid !== uid && contacted(room, uid, player.uid) && !secret?.checks?.[player.uid])
      .map((player) => player.uid);
    if (pending.length === 0) return;
    void recordContactIntel(session.code, pending[0]).catch((err: unknown) => {
      setError(describeError(err));
    });
  }, [session, room, uid, phase, players, secret?.checks]);

  useEffect(() => {
    if (!session || !room || !uid || phase !== "round2" || !me?.danceMarks) return;
    const pending = Object.keys(me.danceMarks).filter(
      (targetUid) => danceMatched(room, uid, targetUid) && !secret?.checks?.[targetUid],
    );
    if (pending.length === 0) return;
    void recordDanceIntel(session.code).catch((err: unknown) => {
      setError(describeError(err));
    });
  }, [session, room, uid, phase, me?.danceMarks, secret?.checks]);

  useEffect(() => {
    if (!session || phase !== "round2" || !secret?.pendingIntel) return;
    void dismissIntel(session.code).catch((err: unknown) => {
      setError(describeError(err));
    });
  }, [session, phase, secret?.pendingIntel]);

  useEffect(() => {
    if (!session || !ready || !room || !uid || me) return;
    clearPlayerSession();
    setSession(null);
    setError(room.phase === "lobby" ? "This dossier was removed. Register again." : "This phone is no longer in the game. Ask the host.");
  }, [session, ready, room, uid, me]);

  useEffect(() => {
    if (!session || !me) return undefined;
    const stopWatching = watchPlayerPresence(session.code);
    const reconnect = () => {
      if (document.visibilityState !== "visible") return;
      void markPlayerOnline(session.code).catch(() => undefined);
    };
    document.addEventListener("visibilitychange", reconnect);
    window.addEventListener("pageshow", reconnect);
    return () => {
      stopWatching();
      document.removeEventListener("visibilitychange", reconnect);
      window.removeEventListener("pageshow", reconnect);
    };
  }, [session, me]);

  return (
    <main className="shell player-shell">
      <header className="topbar">
        {me ? (
          <p className="agent-chip" data-testid="agent-identity" aria-label={`You are ${me.name}`}>
            <img src={me.photo} alt="" />
            <span>{me.name}</span>
          </p>
        ) : session?.name ? (
          <p className="role">{session.name}</p>
        ) : (
          <p className="brand">{GAME_TITLE}</p>
        )}
        {emulatorMode ? <p className="badge">Local emulator</p> : null}
        <p className="brand player-doll">
          {me || session?.name ? <span className="sr-only">{GAME_TITLE}</span> : null}
          <Matryoshka />
        </p>
      </header>

      {error || secretError || (session && roomError) ? (
        <p className="banner" role="alert">{error || secretError || roomError}</p>
      ) : null}

      {booting ? <p className="status">Rejoining…</p> : null}

      {!booting && !session && code.length !== 4 ? (
        <section className="panel">
          <h1>Join from the host</h1>
          <p className="muted">Open the join link or scan the QR code on the host TV.</p>
        </section>
      ) : null}

      {!booting && !session && code.length === 4 ? (
        <form className="panel join-form" onSubmit={(event) => void onSubmit(event)}>
          <DollNest />
          <h1>Register</h1>
          <NameAutocomplete
            value={name}
            takenNames={takenNames}
            disabled={busy}
            onChange={setName}
          />
          <label htmlFor="selfie">Selfie</label>
          <input
            id="selfie"
            className="sr-only"
            data-testid="selfie-input"
            type="file"
            accept="image/*"
            capture="user"
            aria-describedby="selfie-hint"
            onChange={(event) => {
              const file = event.target.files?.[0];
              event.target.value = "";
              void onSelfie(file);
            }}
          />
          <label htmlFor="selfie" className="file-button">Take Selfie</label>
          <p className="muted selfie-hint" id="selfie-hint">Your face must be recognizable</p>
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
            disabled={busy || code.length !== 4 || !canonicalBookName(name) || takenNames.has(name.trim().toLowerCase())}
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

      {session && room && me && (phase === "lobby" || phase === "briefing" || phase === "names") ? (
        <section className="panel player-stage" data-testid="player-state">
          <p className="kicker">You're in</p>
          <img className="selfie-preview" src={me.photo} alt="" />
          <h1>{me.name}</h1>
          <p className="room-chip">{session.code}</p>
          <p className="status" data-testid="player-prompt">
            {phase === "briefing"
              ? "Look at the TV for your mission briefing"
              : phase === "names"
                ? "Look at the TV and cross off unused spy names"
                : "Waiting for the host"}
          </p>
          <DollNest />
        </section>
      ) : null}

      {session && room && me && uid && phase === "round1" ? (
        <section className="panel player-stage" data-testid="player-state">
          <p className="kicker">Spy Talk</p>
          <RoundOne
            room={room}
            uid={uid}
            players={players}
            asked={me.asked ?? {}}
            checks={secret?.checks ?? {}}
            holdIncoming={Boolean(secret?.pendingIntel)}
            busy={busy}
            onAsk={(targetUid) => run(() => askAgent(session.code, targetUid))}
            onCancel={() => run(() => cancelAsk(session.code))}
            onRespond={(accept) => run(() => respondToAsk(session.code, accept))}
            onAnswered={() => run(() => confirmAnswer(session.code))}
            onLeave={() => run(() => leaveAsk(session.code))}
          />
        </section>
      ) : null}

      {session && room && me && phase === "round2" && !room.danceDone ? (
        <section className="panel player-stage" data-testid="player-state">
          <DollNest dancing still={!room.dancePlaying} />
          <h1 data-testid="player-prompt">Sasha dance</h1>
        </section>
      ) : null}

      {session && room && me && phase === "round2" && room.danceDone ? (
        <section className="panel player-stage" data-testid="player-state">
          <p className="kicker">Round 2 · Sasha dance</p>
          <h1 data-testid="player-prompt">{DANCE_SELECT_PROMPT}</h1>
          <p className="muted">
            You can mark up to {DANCE_PARTNER_MAX}. They must mark you too. If you both name each other, you find out if that person is a spy.
          </p>
          <p className="muted">
            {dancePicks.length} of {DANCE_PARTNER_MAX} marked
          </p>
          <DossierPick
            players={players}
            selected={dancePicks}
            disabledUid={uid ?? undefined}
            statusFor={(targetUid) => {
              const role = uid && danceMatched(room, uid, targetUid) ? secret?.checks?.[targetUid] : undefined;
              if (!role) return { label: "Waiting", tone: "waiting" };
              return role === "double"
                ? { label: "Double agent", tone: "double" }
                : { label: "Loyal spy", tone: "spy" };
            }}
            onPick={(picked) => toggleDanceMark(session.code, picked)}
          />
        </section>
      ) : null}

      {session && room && me && phase === "round3" ? (
        <section className="panel player-stage" data-testid="player-state">
          <p className="kicker">Round 3</p>
          <h1 data-testid="player-prompt">{game?.title ?? room.prompt}</h1>
          <GroupCard room={room} uid={uid} players={players} />
          {game?.scoring === "pictionary" ? (
            <p className="artist-call" data-testid="artist-number">
              Artist number {currentPictionaryIndex(room, game) + 1} of {pictionaryRoundCount(game)}
            </p>
          ) : null}
          {game ? <p className="clue-card">{game.rules}</p> : <p className="muted">Wait for the host.</p>}
          {ROUND2_GAMES.length > 0 ? (
            <p className="muted">
              Game {(room.gameIndex ?? 0) + 1} of {ROUND2_GAMES.length}. Look at the TV for the timer.
            </p>
          ) : null}
        </section>
      ) : null}

      {session && room && me && phase === "reveal" ? (
        <section className="panel player-stage" data-testid="player-state">
          <p className="kicker">Reveal</p>
          <h1 data-testid="player-prompt">{room.prompt}</h1>
        </section>
      ) : null}

      {session && room && me && voteStage === "categories" ? (
        <section className="panel player-stage" data-testid="player-state">
          <p className="kicker">Vote</p>
          <VoteFlow
            players={players}
            uid={uid}
            votes={votes}
            voteIndex={voteIndex}
            busy={busy}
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

      {session && room && me && voteStage === "hunt" ? (
        <section className="panel player-stage" data-testid="player-state">
          <p className="kicker">Vote</p>
          <HuntFlow
            players={players}
            doubleCount={huntNeeded}
            huntIndex={Math.min(huntIndex, huntNeeded - 1)}
            huntPicks={huntPicks}
            busy={busy}
            onPick={(picked) => {
              const slot = Math.min(huntIndex, huntNeeded - 1);
              setHuntPicks((current) => {
                const next = current.slice();
                if (next[slot] === picked) {
                  next[slot] = "";
                  return next;
                }
                next[slot] = picked;
                return next;
              });
              if (huntPicks[slot] === picked) return;
              if (slot >= huntNeeded - 1) return;
              if (voteAdvanceTimer.current) window.clearTimeout(voteAdvanceTimer.current);
              voteAdvanceTimer.current = window.setTimeout(() => {
                setHuntIndex((current) => (current === slot ? Math.min(current + 1, huntNeeded - 1) : current));
              }, 420);
            }}
            onBack={() => {
              if (voteAdvanceTimer.current) window.clearTimeout(voteAdvanceTimer.current);
              setHuntIndex((current) => Math.max(0, current - 1));
            }}
            onForward={() => {
              if (voteAdvanceTimer.current) window.clearTimeout(voteAdvanceTimer.current);
              setHuntIndex((current) => Math.min(current + 1, huntNeeded - 1));
            }}
            onSubmit={() =>
              void run(() => submitHuntGuesses(session.code, huntPicks.filter(Boolean)))
            }
          />
        </section>
      ) : null}

      {session && room && me && voteStage === "done" ? (
        <section className="panel player-stage" data-testid="player-state">
          <p className="kicker">Vote</p>
          <div className="vote-progress" aria-hidden="true">
            {VOTE_CATEGORIES.map((item) => (
              <span key={item.id} className="done">
                {item.emoji}
              </span>
            ))}
            <span className="done">{HUNT_VOTE.emoji}</span>
          </div>
          <h1 data-testid="player-prompt">Votes submitted</h1>
          <p className="status" data-testid="vote-wait">
            {players.every((player) => Object.keys(player.huntGuesses).length > 0)
              ? "Everyone has voted. Look at the TV."
              : "Waiting for everyone to complete voting."}
          </p>
          <DollNest />
        </section>
      ) : null}

      {session && room && me && (phase === "awards" || phase === "ended") ? (
        <section className="panel player-stage" data-testid="player-state">
          <p className="kicker">{phase === "ended" ? "Ended" : "Awards"}</p>
          <h1 data-testid="player-prompt">{room.prompt}</h1>
          <p className="muted">Look at the TV for the winners.</p>
        </section>
      ) : null}

      {session && room && me && phase !== "round2" ? (
        <IntelDialog
          secret={secret}
          players={players}
          room={room}
          uid={uid}
          busy={busy}
          onDismiss={() => run(() => dismissIntel(session.code))}
        />
      ) : null}
    </main>
  );
}
