import { onAuthStateChanged, signInAnonymously, type User } from "firebase/auth";
import {
  get,
  onDisconnect,
  onValue,
  ref,
  runTransaction,
  set,
  update,
  type Unsubscribe,
} from "firebase/database";
import { isPlayCode, randomLetters } from "./codes";
import {
  NAME_MAX,
  PHASE_PROMPTS,
  PHOTO_MAX_CHARS,
  STATION_IDS,
  THANK_YOU_MESSAGE,
} from "./content";
import {
  assignRoles,
  assignTeams,
  buildResults,
  handshakeTarget,
  huntPickCount,
  pairFound,
  pairKey,
  pickHandshakeQuestion,
  sameTeam,
  teamComplete,
  teamIdFor,
} from "./game";
import { placeholderSelfie } from "./photo";
import { auth, configError, db } from "./firebase";
import type {
  AgentSecret,
  ConnectedPlayer,
  PlayerRecord,
  PlayerVotes,
  Room,
  RoomPhase,
  RoomResults,
  StationSecrets,
  VoteCategory,
} from "../types";

const HOST_ROOM_KEY = "party.hostRoom";
const PLAYER_KEY = "party.player";
const ROOM_TTL_MS = 24 * 60 * 60 * 1000;
const BLOCKED_CODES = new Set([
  "ANAL", "ANUS", "ARSE", "BOOB", "BUTT", "CLIT", "COCK", "COON", "CRAP", "CUNT",
  "DAMN", "DICK", "DYKE", "FUCK", "HELL", "JIZZ", "KILL", "KINK", "NAZI", "PISS",
  "POOP", "PORN", "RAPE", "SEXY", "SHAG", "SHIT", "SLAG", "SLUT", "SUCK", "THOT",
  "TITS", "TURD", "TWAT", "WANK",
]);
const BLOCKED_PREFIXES = ["ASS", "COC", "CUM", "DIC", "FAG", "FUK", "JEW", "KKK", "NIG", "PIS", "SHI"];

function isBlockedCode(code: string): boolean {
  return BLOCKED_CODES.has(code) || BLOCKED_PREFIXES.some((prefix) => code.startsWith(prefix));
}

export type PlayerSession = {
  code: string;
  name: string;
};

function database() {
  if (!db) throw new Error(configError ?? "Firebase is not configured.");
  return db;
}

let userPromise: Promise<User> | null = null;

export function ensureUser(): Promise<User> {
  if (userPromise) return userPromise;
  if (!auth) return Promise.reject(new Error(configError ?? "Firebase is not configured."));
  const activeAuth = auth;
  const pending = new Promise<User>((resolve, reject) => {
    const unsubscribe = onAuthStateChanged(
      activeAuth,
      (user) => {
        if (user) {
          unsubscribe();
          resolve(user);
          return;
        }
        signInAnonymously(activeAuth)
          .then((credential) => {
            unsubscribe();
            resolve(credential.user);
          })
          .catch((error: unknown) => {
            unsubscribe();
            reject(error);
          });
      },
      (error) => {
        unsubscribe();
        reject(error);
      },
    );
  });
  userPromise = pending.then(
    (user) => user,
    (error: unknown) => {
      userPromise = null;
      throw error;
    },
  );
  return userPromise;
}

export function describeError(error: unknown): string {
  if (typeof error === "object" && error && "code" in error) {
    const code = String(error.code);
    if (code.includes("network-request-failed")) {
      return "Can't reach the game server. Start it with npm run emulators, then refresh.";
    }
    if (code === "PERMISSION_DENIED") return "The room rejected that update.";
  }
  return error instanceof Error ? error.message : "Something went wrong.";
}

export function isExpired(createdAt: number): boolean {
  return Date.now() - createdAt > ROOM_TTL_MS;
}

export function cleanCode(code: string): string {
  const cleaned = code.toUpperCase().replace(/[^A-Z]/g, "");
  if (!/^[A-Z]{4}$/.test(cleaned)) throw new Error("Enter the 4-letter room code.");
  return cleaned;
}

export function cleanName(name: string): string {
  const trimmed = name.trim();
  if (!trimmed || trimmed.length > NAME_MAX) {
    throw new Error(`Use a cover name between 1 and ${NAME_MAX} characters.`);
  }
  return trimmed;
}

export function cleanPhoto(photo: string): string {
  if (!photo.startsWith("data:image/jpeg;base64,") || photo.length > PHOTO_MAX_CHARS) {
    throw new Error("Take a selfie photo to register.");
  }
  return photo;
}

function randomCode(): string {
  const bytes = new Uint8Array(4);
  crypto.getRandomValues(bytes);
  const letters = "ABCDEFGHIJKLMNOPQRSTUVWXYZ";
  return Array.from(bytes, (byte) => letters[byte % 26]).join("");
}

function newStationSecrets(): StationSecrets {
  const stations: StationSecrets = {};
  const used = new Set<string>();
  for (const stationId of STATION_IDS) {
    let code = randomLetters(4);
    while (used.has(code) || isBlockedCode(code)) code = randomLetters(4);
    used.add(code);
    stations[stationId] = code;
  }
  return stations;
}

async function writeStationSecrets(code: string): Promise<void> {
  await set(ref(database(), `secrets/${code}/stations`), newStationSecrets());
}

export async function createRoom(hostUid: string): Promise<string> {
  for (let attempt = 0; attempt < 8; attempt += 1) {
    const code = randomCode();
    if (isBlockedCode(code)) continue;
    const result = await runTransaction(ref(database(), `rooms/${code}`), (current: Room | null) => {
      if (current && typeof current.createdAt === "number" && !isExpired(current.createdAt)) {
        return;
      }
      return {
        hostUid,
        status: "lobby",
        phase: "lobby",
        round: 0,
        prompt: PHASE_PROMPTS.lobby,
        createdAt: Date.now(),
      };
    });
    if (result.committed) {
      await writeStationSecrets(code);
      return code;
    }
  }
  throw new Error("Could not create a room. Try again.");
}

async function ensureStationSecrets(code: string): Promise<void> {
  const snap = await get(ref(database(), `secrets/${code}/stations`));
  if (!snap.exists()) await writeStationSecrets(code);
}

async function resumeOrCreate(forceNew: boolean): Promise<string> {
  const user = await ensureUser();
  if (!forceNew) {
    const existing = sessionStorage.getItem(HOST_ROOM_KEY);
    if (existing && /^[A-Z]{4}$/.test(existing) && !isBlockedCode(existing)) {
      const snap = await get(ref(database(), `rooms/${existing}`));
      const room = snap.val() as Room | null;
      if (room?.hostUid === user.uid && !isExpired(room.createdAt)) {
        await ensureStationSecrets(existing);
        return existing;
      }
    }
  }
  const code = await createRoom(user.uid);
  sessionStorage.setItem(HOST_ROOM_KEY, code);
  return code;
}

let hostRoomPromise: Promise<string> | null = null;

export function claimHostRoom(): Promise<string> {
  if (!hostRoomPromise) {
    hostRoomPromise = resumeOrCreate(false).catch((error: unknown) => {
      hostRoomPromise = null;
      throw error;
    });
  }
  return hostRoomPromise;
}

export function createFreshRoom(): Promise<string> {
  hostRoomPromise = resumeOrCreate(true).catch((error: unknown) => {
    hostRoomPromise = null;
    throw error;
  });
  return hostRoomPromise;
}

function listFromFirebase<T>(value: unknown): T[] {
  if (!value) return [];
  if (Array.isArray(value)) return value.filter((item): item is T => Boolean(item));
  if (typeof value !== "object") return [];
  const record = value as Record<string, T>;
  return Object.keys(record)
    .filter((key) => /^\d+$/.test(key))
    .sort((left, right) => Number(left) - Number(right))
    .map((key) => record[key])
    .filter((item): item is T => Boolean(item));
}

function normalizeResults(results: Room["results"]): RoomResults | undefined {
  if (!results) return undefined;
  const raw = results as unknown as Record<string, unknown>;
  return {
    mixer: listFromFirebase(raw.mixer),
    stations: listFromFirebase(raw.stations),
    overall: listFromFirebase(raw.overall),
    dressed: listFromFirebase(raw.dressed),
    actor: listFromFirebase(raw.actor),
    sidekick: listFromFirebase(raw.sidekick),
    cover: listFromFirebase(raw.cover),
  };
}

function normalizeRoom(room: Room): Room {
  if (!room.results) return room;
  return { ...room, results: normalizeResults(room.results) };
}

export function subscribeRoom(
  code: string,
  onRoom: (room: Room | null) => void,
  onError: (message: string) => void,
): Unsubscribe {
  return onValue(
    ref(database(), `rooms/${code}`),
    (snap) => {
      onRoom(snap.exists() ? normalizeRoom(snap.val() as Room) : null);
    },
    (error) => onError(error.message),
  );
}

export function subscribeAgentSecret(
  code: string,
  uid: string,
  onSecret: (secret: AgentSecret | null) => void,
  onError: (message: string) => void,
): Unsubscribe {
  return onValue(
    ref(database(), `secrets/${code}/agents/${uid}`),
    (snap) => onSecret(snap.exists() ? (snap.val() as AgentSecret) : null),
    (error) => onError(error.message),
  );
}

export function subscribeStationSecrets(
  code: string,
  onStations: (stations: StationSecrets | null) => void,
  onError: (message: string) => void,
): Unsubscribe {
  return onValue(
    ref(database(), `secrets/${code}/stations`),
    (snap) => onStations(snap.exists() ? (snap.val() as StationSecrets) : null),
    (error) => onError(error.message),
  );
}

function mapPlayers(room: Room | null, connectedOnly: boolean): ConnectedPlayer[] {
  if (!room?.players) return [];
  return Object.entries(room.players)
    .filter((entry): entry is [string, PlayerRecord] => {
      const player = entry[1];
      if (!player?.name || !player.photo) return false;
      return connectedOnly ? Boolean(player.connected) : true;
    })
    .map(([uid, player]) => ({
      uid,
      name: player.name,
      photo: player.photo,
      joinedAt: player.joinedAt,
      asked: player.asked ?? {},
      stations: player.stations ?? {},
      huntGuesses: player.huntGuesses ?? {},
      votes: player.votes ?? {},
    }))
    .sort((a, b) => a.joinedAt - b.joinedAt || a.name.localeCompare(b.name));
}

export function connectedPlayers(room: Room | null): ConnectedPlayer[] {
  return mapPlayers(room, true);
}

export function registeredPlayers(room: Room | null): ConnectedPlayer[] {
  return mapPlayers(room, false);
}

function takenNames(room: Room, exceptUid: string): Set<string> {
  const names = new Set<string>();
  for (const [uid, player] of Object.entries(room.players ?? {})) {
    if (uid !== exceptUid && player?.name) names.add(player.name.trim().toLowerCase());
  }
  return names;
}

async function ensureAgentCode(code: string, uid: string): Promise<string> {
  const secretRef = ref(database(), `secrets/${code}/agents/${uid}`);
  const existing = await get(secretRef);
  const current = existing.val() as AgentSecret | null;
  if (current?.code && isPlayCode(current.code)) return current.code;
  const nextCode = randomLetters(4);
  await set(secretRef, { code: nextCode });
  return nextCode;
}

export async function joinRoom(code: string, name: string, photo?: string | null): Promise<PlayerSession> {
  const roomCode = cleanCode(code);
  const displayName = cleanName(name);
  const selfie = photo ? cleanPhoto(photo) : placeholderSelfie(displayName);
  const user = await ensureUser();
  const roomSnap = await get(ref(database(), `rooms/${roomCode}`));
  if (!roomSnap.exists()) throw new Error("That room code doesn't exist.");
  const room = roomSnap.val() as Room;
  if (isExpired(room.createdAt)) throw new Error("That room has expired.");
  if (room.phase !== "lobby") throw new Error("Registration is closed.");
  if (takenNames(room, user.uid).has(displayName.toLowerCase())) {
    throw new Error("That cover name is taken. Pick another.");
  }
  const playerRef = ref(database(), `rooms/${roomCode}/players/${user.uid}`);
  const existingPlayer = room.players?.[user.uid];
  const player: PlayerRecord = {
    name: displayName,
    photo: selfie,
    connected: true,
    joinedAt: typeof existingPlayer?.joinedAt === "number" ? existingPlayer.joinedAt : Date.now(),
  };
  await set(playerRef, player);
  await ensureAgentCode(roomCode, user.uid);
  const disconnect = onDisconnect(playerRef);
  await disconnect.cancel().catch(() => undefined);
  await disconnect.update({ connected: false });
  const session = { code: roomCode, name: displayName };
  sessionStorage.setItem(PLAYER_KEY, JSON.stringify(session));
  return session;
}

export async function resumeRoom(code: string, name: string): Promise<PlayerSession> {
  const roomCode = cleanCode(code);
  const user = await ensureUser();
  const roomSnap = await get(ref(database(), `rooms/${roomCode}`));
  if (!roomSnap.exists()) throw new Error("That room code doesn't exist.");
  const room = roomSnap.val() as Room;
  if (isExpired(room.createdAt)) throw new Error("That room has expired.");
  const existingPlayer = room.players?.[user.uid];
  if (!existingPlayer?.name || !existingPlayer.photo) {
    throw new Error("Register again to join this room.");
  }
  const playerRef = ref(database(), `rooms/${roomCode}/players/${user.uid}`);
  await update(playerRef, { connected: true });
  await ensureAgentCode(roomCode, user.uid);
  const disconnect = onDisconnect(playerRef);
  await disconnect.cancel().catch(() => undefined);
  await disconnect.update({ connected: false });
  const session = { code: roomCode, name: existingPlayer.name || name };
  sessionStorage.setItem(PLAYER_KEY, JSON.stringify(session));
  return session;
}

export function readPlayerSession(): PlayerSession | null {
  try {
    const raw = sessionStorage.getItem(PLAYER_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as Partial<PlayerSession>;
    if (!parsed.code || !parsed.name || !/^[A-Z]{4}$/.test(parsed.code)) return null;
    return { code: parsed.code, name: parsed.name };
  } catch {
    return null;
  }
}

async function setPhase(code: string, phase: RoomPhase, round: number, status: Room["status"] = "live") {
  return update(ref(database(), `rooms/${code}`), {
    status,
    phase,
    round,
    prompt: PHASE_PROMPTS[phase] ?? phase,
  });
}

export async function startRound(code: string) {
  const roomSnap = await get(ref(database(), `rooms/${code}`));
  const room = roomSnap.val() as Room | null;
  if (!room) throw new Error("That room is gone.");
  const players = registeredPlayers(room);
  if (players.length < 2) throw new Error("Need at least 2 registered actors to start.");
  const assigned = assignTeams(players);
  await update(ref(database(), `rooms/${code}`), {
    status: "live",
    phase: "round1",
    round: 1,
    prompt: PHASE_PROMPTS.round1,
    teams: assigned.teams,
    starts: assigned.starts,
    finds: null,
    teamDone: null,
    handshakes: null,
    active: null,
  });
}

export async function loadDoubles(code: string, players: ConnectedPlayer[]): Promise<Record<string, true>> {
  const doubles: Record<string, true> = {};
  await Promise.all(
    players.map(async (player) => {
      const snap = await get(ref(database(), `secrets/${code}/agents/${player.uid}/role`));
      if (snap.val() === "double") doubles[player.uid] = true;
    }),
  );
  return doubles;
}

export async function nextPhase(code: string, room: Room) {
  const phase = room.phase;
  const players = registeredPlayers(room);
  if (phase === "round1") return setPhase(code, "round2", 2);
  if (phase === "round2") return setPhase(code, "dance", 2);
  if (phase === "dance") {
    if (players.length < 2) throw new Error("Need at least 2 registered actors for round 3.");
    const assigned = assignRoles(players);
    const updates: Record<string, unknown> = {};
    for (const player of players) {
      updates[`secrets/${code}/agents/${player.uid}/role`] = assigned.roles[player.uid];
      updates[`secrets/${code}/agents/${player.uid}/clue`] = assigned.clues[player.uid];
    }
    updates[`rooms/${code}/status`] = "live";
    updates[`rooms/${code}/phase`] = "round3";
    updates[`rooms/${code}/round`] = 3;
    updates[`rooms/${code}/prompt`] = PHASE_PROMPTS.round3;
    return update(ref(database()), updates);
  }
  if (phase === "round3") {
    const doubles = await loadDoubles(code, players);
    return update(ref(database(), `rooms/${code}`), {
      status: "live",
      phase: "reveal",
      round: 3,
      prompt: PHASE_PROMPTS.reveal,
      reveal: {
        message: THANK_YOU_MESSAGE,
        doubles,
      },
    });
  }
  if (phase === "reveal") return setPhase(code, "parade", 3);
  if (phase === "parade") return setPhase(code, "vote", 3);
  if (phase === "vote") {
    const doubles = room.reveal?.doubles ?? (await loadDoubles(code, players));
    const results = buildResults(players, doubles, room);
    return update(ref(database(), `rooms/${code}`), {
      status: "live",
      phase: "awards",
      round: 3,
      prompt: PHASE_PROMPTS.awards,
      results,
    });
  }
  if (phase === "awards") return endRoom(code);
  throw new Error("The game cannot advance from here.");
}

export function endRoom(code: string) {
  return update(ref(database(), `rooms/${code}`), {
    status: "ended",
    phase: "ended",
    prompt: PHASE_PROMPTS.ended,
  });
}

async function readRoom(code: string): Promise<Room> {
  const snap = await get(ref(database(), `rooms/${code}`));
  const room = snap.val() as Room | null;
  if (!room) throw new Error("That room is gone.");
  return room;
}

async function clearActive(code: string, left: string, right: string) {
  await update(ref(database()), {
    [`rooms/${code}/active/${left}`]: null,
    [`rooms/${code}/active/${right}`]: null,
  });
}

export async function askAgent(code: string, targetUid: string) {
  const user = await ensureUser();
  if (user.uid === targetUid) throw new Error("Pick another agent.");
  const room = await readRoom(code);
  if (room.phase !== "round1") throw new Error("Round 1 is over.");
  if (!room.players?.[user.uid] || !room.players?.[targetUid]) throw new Error("That agent is gone.");
  if (room.players[user.uid]?.asked?.[targetUid]) throw new Error("You already asked them.");
  if (pairFound(room, user.uid, targetUid)) throw new Error("Your team already found them.");
  if (handshakeTarget(room, user.uid) || room.active?.[user.uid]) {
    throw new Error("Finish your current question first.");
  }
  if (handshakeTarget(room, targetUid) || room.active?.[targetUid] || room.handshakes?.[targetUid]) {
    throw new Error("That agent is busy.");
  }

  const mine = await runTransaction(ref(database(), `rooms/${code}/active/${user.uid}`), (current: string | null) => {
    if (current) return;
    return targetUid;
  });
  if (!mine.committed) throw new Error("Finish your current question first.");

  const theirs = await runTransaction(ref(database(), `rooms/${code}/active/${targetUid}`), (current: string | null) => {
    if (current) return;
    return user.uid;
  });
  if (!theirs.committed) {
    await set(ref(database(), `rooms/${code}/active/${user.uid}`), null);
    throw new Error("That agent is busy.");
  }

  try {
    await set(ref(database(), `rooms/${code}/handshakes/${targetUid}`), {
      from: user.uid,
      status: "pending",
      question: pickHandshakeQuestion(),
      createdAt: Date.now(),
    });
  } catch (error) {
    await clearActive(code, user.uid, targetUid);
    throw error;
  }
}

export async function respondToAsk(code: string, accept: boolean) {
  const user = await ensureUser();
  const room = await readRoom(code);
  const handshake = room.handshakes?.[user.uid];
  if (!handshake || handshake.status !== "pending") throw new Error("No question is waiting.");
  if (!accept) {
    await update(ref(database()), {
      [`rooms/${code}/handshakes/${user.uid}`]: null,
      [`rooms/${code}/active/${user.uid}`]: null,
      [`rooms/${code}/active/${handshake.from}`]: null,
    });
    return;
  }
  await set(ref(database(), `rooms/${code}/handshakes/${user.uid}/status`), "accepted");
}

export async function completeAsk(code: string) {
  const user = await ensureUser();
  const room = await readRoom(code);
  const targetUid = Object.entries(room.handshakes ?? {}).find(([, handshake]) => handshake.from === user.uid)?.[0];
  const handshake = targetUid ? room.handshakes?.[targetUid] : undefined;
  if (!targetUid || !handshake || handshake.status !== "accepted") {
    throw new Error("Wait until they accept, then mark it answered.");
  }
  const ally = sameTeam(room, user.uid, targetUid);
  const teamId = teamIdFor(room.teams, user.uid);
  const updates: Record<string, unknown> = {
    [`rooms/${code}/handshakes/${targetUid}`]: null,
    [`rooms/${code}/active/${user.uid}`]: null,
    [`rooms/${code}/active/${targetUid}`]: null,
    [`rooms/${code}/players/${user.uid}/asked/${targetUid}`]: ally ? "ally" : "other",
    [`rooms/${code}/players/${user.uid}/reveal`]: { target: targetUid, ally },
  };
  if (ally && teamId) {
    updates[`rooms/${code}/finds/${teamId}/${pairKey(user.uid, targetUid)}`] = true;
  }
  await update(ref(database()), updates);
  if (!ally || !teamId) return;
  const latest = await readRoom(code);
  if (!teamComplete(latest, teamId) || latest.teamDone?.[teamId]) return;
  try {
    await set(ref(database(), `rooms/${code}/teamDone/${teamId}`), Date.now());
  } catch {
    // Another teammate already recorded the finish.
  }
}

export async function dismissReveal(code: string) {
  const user = await ensureUser();
  await set(ref(database(), `rooms/${code}/players/${user.uid}/reveal`), null);
}

export async function submitStation(code: string, stationId: string, typed: string) {
  const playCode = typed.toUpperCase().replace(/[^A-Z]/g, "");
  if (!isPlayCode(playCode)) throw new Error("Enter the 4-letter station code.");
  if (!STATION_IDS.includes(stationId as (typeof STATION_IDS)[number])) {
    throw new Error("Unknown station.");
  }
  const user = await ensureUser();
  try {
    await set(ref(database(), `proofs/${code}/${user.uid}/stations/${stationId}`), playCode);
  } catch {
    throw new Error("That station code is wrong.");
  }
  await set(ref(database(), `rooms/${code}/players/${user.uid}/stations/${stationId}`), true);
}

export async function submitHuntGuesses(code: string, targetUids: string[], playerCount: number) {
  const unique = [...new Set(targetUids)];
  const needed = huntPickCount(playerCount);
  if (unique.length !== needed) {
    throw new Error(needed === 1 ? "Pick 1 double agent." : `Pick ${needed} double agents.`);
  }
  const user = await ensureUser();
  if (unique.includes(user.uid)) throw new Error("You cannot pick yourself.");
  const guesses: Record<string, true> = {};
  for (const uid of unique) guesses[uid] = true;
  await set(ref(database(), `rooms/${code}/players/${user.uid}/huntGuesses`), guesses);
}

export async function submitVotes(code: string, votes: PlayerVotes) {
  const user = await ensureUser();
  const categories: VoteCategory[] = ["dressed", "actor", "sidekick", "cover"];
  const cleaned: PlayerVotes = {};
  for (const category of categories) {
    const pick = votes[category];
    if (!pick) throw new Error("Vote in every category.");
    if (pick === user.uid) throw new Error("You cannot vote for yourself.");
    cleaned[category] = pick;
  }
  await set(ref(database(), `rooms/${code}/players/${user.uid}/votes`), cleaned);
}
