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
  DANCE_PARTNER_MAX,
  DANCE_SELECT_PROMPT,
  NAME_MAX,
  PHASE_PROMPTS,
  PHOTO_MAX_CHARS,
  PLAYER_MAX,
  PICTIONARY_WORDS,
  ROUND1_TIMER_SECONDS,
  ROUND2_GAMES,
  THANK_YOU_MESSAGE,
  huntPrompt,
} from "./content";
import {
  accuracyNames,
  assignRoles,
  assignTeams,
  buildResults,
  canonicalBookName,
  contacted,
  currentPictionaryIndex,
  currentRound2Game,
  danceMatched,
  doubleCountFor,
  gamesAreOpen,
  handshakeTarget,
  huntPickCount,
  idleTimer,
  phaseTimerSeconds,
  runningTimer,
  timerWrite,
  pairKey,
  pickHandshakeQuestion,
  pickLoyalNames,
  pickOne,
  placeNames,
  pictionaryRoundCount,
  round2GameReady,
  round2WinnersMarked,
  teamIdsOf,
  teamMemberIds,
  timerRemainingMs,
} from "./game";
import { placeholderSelfie } from "./photo";
import { auth, authPersistenceReady, configError, db } from "./firebase";
import type {
  AgentRole,
  AgentSecret,
  ConnectedPlayer,
  IntelReveal,
  PlayerRecord,
  PlayerVotes,
  Room,
  RoomPhase,
  RoomResults,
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

function readStore(key: string): string | null {
  try {
    return localStorage.getItem(key) ?? sessionStorage.getItem(key);
  } catch {
    return sessionStorage.getItem(key);
  }
}

function writeStore(key: string, value: string): void {
  try {
    localStorage.setItem(key, value);
  } catch {
    // Private mode can block localStorage; sessionStorage still helps this tab.
  }
  sessionStorage.setItem(key, value);
}

function clearStore(key: string): void {
  try {
    localStorage.removeItem(key);
  } catch {
    // Ignore blocked storage.
  }
  sessionStorage.removeItem(key);
}

export function ensureUser(): Promise<User> {
  if (userPromise) return userPromise;
  if (!auth) return Promise.reject(new Error(configError ?? "Firebase is not configured."));
  const activeAuth = auth;
  const pending = authPersistenceReady.then(
    () =>
      new Promise<User>((resolve, reject) => {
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
      }),
  );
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
  const bookName = canonicalBookName(trimmed);
  if (!bookName) throw new Error("Pick a name from the spy book.");
  return bookName;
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
    if (result.committed) return code;
  }
  throw new Error("Could not create a room. Try again.");
}

async function resumeOrCreate(forceNew: boolean): Promise<string> {
  const user = await ensureUser();
  if (!forceNew) {
    const existing = readStore(HOST_ROOM_KEY);
    if (existing && /^[A-Z]{4}$/.test(existing) && !isBlockedCode(existing)) {
      const snap = await get(ref(database(), `rooms/${existing}`));
      const room = snap.val() as Room | null;
      if (room?.hostUid === user.uid && !isExpired(room.createdAt)) {
        return existing;
      }
    }
  }
  const code = await createRoom(user.uid);
  writeStore(HOST_ROOM_KEY, code);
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
    hunters: listFromFirebase(raw.hunters),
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
      connected: Boolean(player.connected),
      joinedAt: player.joinedAt,
      asked: player.asked ?? {},
      danceMarks: player.danceMarks ?? {},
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
  if (current) {
    await update(secretRef, { code: nextCode });
  } else {
    await set(secretRef, { code: nextCode });
  }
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
  const existingPlayer = room.players?.[user.uid];
  if (existingPlayer?.name && existingPlayer.photo) {
    return resumeRoom(roomCode, existingPlayer.name);
  }
  if (room.phase !== "lobby") throw new Error("Registration is closed.");
  const registered = registeredPlayers(room).filter((player) => player.uid !== user.uid);
  if (registered.length >= PLAYER_MAX) throw new Error("This room is full.");
  if (takenNames(room, user.uid).has(displayName.toLowerCase())) {
    throw new Error("That cover name is taken. Pick another.");
  }
  const playerRef = ref(database(), `rooms/${roomCode}/players/${user.uid}`);
  const player: PlayerRecord = {
    name: displayName,
    photo: selfie,
    connected: true,
    joinedAt: Date.now(),
  };
  await set(playerRef, player);
  await ensureAgentCode(roomCode, user.uid);
  const disconnect = onDisconnect(playerRef);
  await disconnect.cancel().catch(() => undefined);
  await disconnect.update({ connected: false });
  const session = { code: roomCode, name: displayName };
  writeStore(PLAYER_KEY, JSON.stringify(session));
  return session;
}

export async function resumeIfRegistered(code: string): Promise<PlayerSession | null> {
  const roomCode = cleanCode(code);
  const user = await ensureUser();
  const roomSnap = await get(ref(database(), `rooms/${roomCode}`));
  if (!roomSnap.exists()) return null;
  const room = roomSnap.val() as Room;
  if (isExpired(room.createdAt)) return null;
  const existingPlayer = room.players?.[user.uid];
  if (!existingPlayer?.name || !existingPlayer.photo) return null;
  return resumeRoom(roomCode, existingPlayer.name);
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
  writeStore(PLAYER_KEY, JSON.stringify(session));
  return session;
}

export function readPlayerSession(): PlayerSession | null {
  try {
    const raw = readStore(PLAYER_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as Partial<PlayerSession>;
    if (!parsed.code || !parsed.name || !/^[A-Z]{4}$/.test(parsed.code)) return null;
    return { code: parsed.code, name: parsed.name };
  } catch {
    return null;
  }
}

export function clearPlayerSession(): void {
  clearStore(PLAYER_KEY);
}

async function setPhase(code: string, phase: RoomPhase, round: number, status: Room["status"] = "live") {
  return update(ref(database(), `rooms/${code}`), {
    status,
    phase,
    round,
    prompt: PHASE_PROMPTS[phase] ?? phase,
  });
}

async function readSecret(code: string, uid: string): Promise<AgentSecret | null> {
  const snap = await get(ref(database(), `secrets/${code}/agents/${uid}`));
  return snap.exists() ? (snap.val() as AgentSecret) : null;
}

async function readRole(code: string, uid: string): Promise<AgentRole> {
  const snap = await get(ref(database(), `secrets/${code}/agents/${uid}/role`));
  const role = snap.val();
  if (role !== "spy" && role !== "double") throw new Error("That agent's file is sealed.");
  return role;
}

async function loadRoles(code: string, players: ConnectedPlayer[]): Promise<Record<string, AgentRole>> {
  const roles: Record<string, AgentRole> = {};
  await Promise.all(
    players.map(async (player) => {
      roles[player.uid] = await readRole(code, player.uid);
    }),
  );
  return roles;
}

export async function startRound(code: string) {
  const roomSnap = await get(ref(database(), `rooms/${code}`));
  const room = roomSnap.val() as Room | null;
  if (!room) throw new Error("That room is gone.");
  const players = registeredPlayers(room);
  if (players.length < 2) throw new Error("Need at least 2 registered actors to start.");
  const doubleCount = doubleCountFor(players.length);
  const assigned = assignRoles(players, doubleCount);
  const updates: Record<string, unknown> = {
    [`rooms/${code}/status`]: "live",
    [`rooms/${code}/phase`]: "round1",
    [`rooms/${code}/round`]: 1,
    [`rooms/${code}/prompt`]: huntPrompt(doubleCount),
    [`rooms/${code}/doubleCount`]: doubleCount,
    [`rooms/${code}/teams`]: assignTeams(players),
    [`rooms/${code}/contacts`]: null,
    [`rooms/${code}/handshakes`]: null,
    [`rooms/${code}/active`]: null,
    [`rooms/${code}/gameIndex`]: 0,
    [`rooms/${code}/round2`]: null,
    [`rooms/${code}/timer`]: timerWrite(runningTimer(ROUND1_TIMER_SECONDS)),
    [`rooms/${code}/danceDone`]: null,
    [`rooms/${code}/huntOpen`]: null,
  };
  for (const player of players) {
    updates[`secrets/${code}/agents/${player.uid}/role`] = assigned.roles[player.uid];
    updates[`secrets/${code}/agents/${player.uid}/checks`] = null;
    updates[`secrets/${code}/agents/${player.uid}/loyals`] = null;
    updates[`secrets/${code}/agents/${player.uid}/pendingIntel`] = null;
    updates[`secrets/${code}/agents/${player.uid}/drawWord`] = null;
  }
  await update(ref(database()), updates);
}

export async function loadDoubles(code: string, players: ConnectedPlayer[]): Promise<Record<string, true>> {
  const doubles: Record<string, true> = {};
  const roles = await loadRoles(code, players);
  for (const player of players) {
    if (roles[player.uid] === "double") doubles[player.uid] = true;
  }
  return doubles;
}

async function grantLoyalIntel(code: string, recipientUids: string[], count: number) {
  const room = await readRoom(code);
  const players = registeredPlayers(room);
  const roles = await loadRoles(code, players);
  const updates: Record<string, unknown> = {};
  for (const uid of recipientUids) {
    const secret = await readSecret(code, uid);
    const names = pickLoyalNames(uid, count, players, roles, secret);
    if (names.length === 0) continue;
    const granted: Record<string, true> = {};
    for (const nameUid of names) {
      updates[`secrets/${code}/agents/${uid}/loyals/${nameUid}`] = true;
      granted[nameUid] = true;
    }
    const pending: IntelReveal = { kind: "loyal", names: granted };
    updates[`secrets/${code}/agents/${uid}/pendingIntel`] = pending;
  }
  if (Object.keys(updates).length > 0) await update(ref(database()), updates);
}

function requireOpenGames(room: Room) {
  if (!gamesAreOpen(room)) throw new Error("The group games are over.");
}

function requirePhaseTimer(room: Room): number {
  const seconds = phaseTimerSeconds(room);
  if (!seconds) throw new Error("This phase has no timer.");
  return seconds;
}

async function clearDrawWords(code: string, room: Room) {
  const updates: Record<string, unknown> = {};
  for (const player of registeredPlayers(room)) {
    updates[`secrets/${code}/agents/${player.uid}/drawWord`] = null;
  }
  if (Object.keys(updates).length > 0) await update(ref(database()), updates);
}

async function dealPictionary(code: string, room: Room, gameId: string, roundIndex: number) {
  const result = room.round2?.[gameId] ?? {};
  const used = { ...(result.pictionaryUsedWords ?? {}) };
  const unusedWords = PICTIONARY_WORDS.filter((word) => !used[word]);
  const word = pickOne(unusedWords.length > 0 ? unusedWords : [...PICTIONARY_WORDS]);
  if (!word) throw new Error("No pictionary words are available.");
  used[word] = true;
  const drawn = { ...(result.pictionaryDrawn ?? {}) };
  const drawers: Record<string, string> = {};
  const updates: Record<string, unknown> = {
    [`rooms/${code}/round2/${gameId}/pictionaryIndex`]: roundIndex,
    [`rooms/${code}/round2/${gameId}/pictionaryUsedWords`]: used,
    [`rooms/${code}/round2/${gameId}/pictionaryWinner`]: null,
    [`rooms/${code}/round2/${gameId}/pictionaryRoundGranted`]: null,
    [`rooms/${code}/timer`]: timerWrite(idleTimer(30)),
  };
  for (const player of registeredPlayers(room)) {
    updates[`secrets/${code}/agents/${player.uid}/drawWord`] = null;
  }
  for (const teamId of teamIdsOf(room)) {
    const members = teamMemberIds(room.teams, teamId);
    const fresh = members.filter((uid) => !drawn[uid]);
    const drawer = pickOne(fresh.length > 0 ? fresh : members);
    if (!drawer) continue;
    drawers[teamId] = drawer;
    drawn[drawer] = true;
    updates[`secrets/${code}/agents/${drawer}/drawWord`] = word;
  }
  updates[`rooms/${code}/round2/${gameId}/pictionaryDrawers`] = drawers;
  updates[`rooms/${code}/round2/${gameId}/pictionaryDrawn`] = drawn;
  await update(ref(database()), updates);
}

async function prepareGame(code: string, room: Room, gameIndex: number) {
  const game = ROUND2_GAMES[gameIndex];
  if (!game) throw new Error("That game is missing.");
  const updates: Record<string, unknown> = {
    [`rooms/${code}/status`]: "live",
    [`rooms/${code}/phase`]: "round3",
    [`rooms/${code}/round`]: 3,
    [`rooms/${code}/gameIndex`]: gameIndex,
    [`rooms/${code}/prompt`]: game.title,
    [`rooms/${code}/timer`]: game.timerSeconds ? timerWrite(idleTimer(game.timerSeconds)) : null,
    [`rooms/${code}/danceDone`]: null,
    [`rooms/${code}/huntOpen`]: null,
  };
  await update(ref(database()), updates);
  if (game.scoring === "pictionary") {
    const fresh = await readRoom(code);
    await dealPictionary(code, fresh, game.id, 0);
  } else {
    await clearDrawWords(code, room);
  }
}

export async function markRound2Misses(code: string, teamId: string, misses: number) {
  const room = await readRoom(code);
  requireOpenGames(room);
  const game = currentRound2Game(room);
  if (!game || game.scoring !== "accuracy") throw new Error("This game scores picture misses.");
  if (!room.teams?.[teamId]) throw new Error("Unknown group.");
  if (room.round2?.[game.id]?.granted) throw new Error("Intel for this game is already out.");
  const cleaned = Math.max(0, Math.min(20, Math.floor(misses)));
  await set(ref(database(), `rooms/${code}/round2/${game.id}/misses/${teamId}`), cleaned);
}

export async function markRound2NextPlace(code: string, teamId: string) {
  const room = await readRoom(code);
  requireOpenGames(room);
  const game = currentRound2Game(room);
  if (!game || game.scoring !== "places") throw new Error("This game scores finish order.");
  if (!room.teams?.[teamId]) throw new Error("Unknown group.");
  if (room.round2?.[game.id]?.granted) throw new Error("Intel for this game is already out.");
  const places = { ...(room.round2?.[game.id]?.places ?? {}) };
  if (places[teamId]) throw new Error("That group already finished.");
  const nextPlace = Object.keys(places).length + 1;
  await set(ref(database(), `rooms/${code}/round2/${game.id}/places/${teamId}`), nextPlace);
}

export async function clearRound2Places(code: string) {
  const room = await readRoom(code);
  requireOpenGames(room);
  const game = currentRound2Game(room);
  if (!game || game.scoring !== "places") throw new Error("This game scores finish order.");
  if (room.round2?.[game.id]?.granted) throw new Error("Intel for this game is already out.");
  await set(ref(database(), `rooms/${code}/round2/${game.id}/places`), null);
}

export async function toggleRound2WinnerTeam(code: string, teamId: string) {
  const room = await readRoom(code);
  requireOpenGames(room);
  const game = currentRound2Game(room);
  if (!game || game.scoring !== "winners") throw new Error("This game needs winning groups.");
  if (!room.teams?.[teamId]) throw new Error("Unknown group.");
  if (room.round2?.[game.id]?.granted) throw new Error("Intel for this game is already out.");
  const current = room.round2?.[game.id]?.winnerTeams?.[teamId];
  await set(ref(database(), `rooms/${code}/round2/${game.id}/winnerTeams/${teamId}`), current ? null : true);
}

export async function markPictionaryWinner(code: string, winner: string) {
  const room = await readRoom(code);
  requireOpenGames(room);
  const game = currentRound2Game(room);
  if (!game || game.scoring !== "pictionary") throw new Error("This is not pictionary.");
  if (winner !== "none" && !room.teams?.[winner]) throw new Error("Unknown group.");
  if (room.round2?.[game.id]?.granted || room.round2?.[game.id]?.pictionaryRoundGranted) {
    throw new Error("Intel for this drawing is already out.");
  }
  await set(ref(database(), `rooms/${code}/round2/${game.id}/pictionaryWinner`), winner);
}

async function sendRound2Intel(code: string) {
  const room = await readRoom(code);
  requireOpenGames(room);
  const game = currentRound2Game(room);
  if (!game) return;
  const result = room.round2?.[game.id];
  if (result?.granted) return;
  if (!round2WinnersMarked(room, game)) throw new Error("Mark the results first.");
  const teamIds = teamIdsOf(room);
  if (game.scoring === "accuracy") {
    for (const teamId of teamIds) {
      const count = accuracyNames(result?.misses?.[teamId] ?? 0);
      if (count > 0) await grantLoyalIntel(code, teamMemberIds(room.teams, teamId), count);
    }
    await set(ref(database(), `rooms/${code}/round2/${game.id}/granted`), true);
    return;
  }
  if (game.scoring === "places") {
    for (const teamId of teamIds) {
      const count = placeNames(result?.places?.[teamId] ?? 99);
      if (count > 0) await grantLoyalIntel(code, teamMemberIds(room.teams, teamId), count);
    }
    await set(ref(database(), `rooms/${code}/round2/${game.id}/granted`), true);
    return;
  }
  if (game.scoring === "winners") {
    const winners = teamIds.filter((teamId) => result?.winnerTeams?.[teamId]);
    if (winners.length === 0) throw new Error("Mark the winning group first.");
    for (const teamId of winners) {
      await grantLoyalIntel(code, teamMemberIds(room.teams, teamId), 6);
    }
    await set(ref(database(), `rooms/${code}/round2/${game.id}/granted`), true);
    return;
  }
  if (result?.pictionaryRoundGranted) return;
  const winner = result?.pictionaryWinner;
  if (!winner) throw new Error("Mark who guessed first, or nobody.");
  if (winner !== "none") {
    await grantLoyalIntel(code, teamMemberIds(room.teams, winner), 2);
  }
  const roundIndex = currentPictionaryIndex(room, game);
  const lastRound = roundIndex >= pictionaryRoundCount(game) - 1;
  const updates: Record<string, unknown> = {
    [`rooms/${code}/round2/${game.id}/pictionaryRoundGranted`]: true,
  };
  if (lastRound) updates[`rooms/${code}/round2/${game.id}/granted`] = true;
  for (const player of registeredPlayers(room)) {
    updates[`secrets/${code}/agents/${player.uid}/drawWord`] = null;
  }
  await update(ref(database()), updates);
}

async function advanceAfterIntel(code: string) {
  const room = await readRoom(code);
  if (!gamesAreOpen(room)) return;
  const game = currentRound2Game(room);
  if (!game) return;
  const result = room.round2?.[game.id];
  if (game.scoring === "pictionary" && result?.pictionaryRoundGranted && !result.granted) {
    await nextPictionaryRound(code);
    return;
  }
  if (result?.granted) await nextPhase(code, room);
}

export async function grantRound2Intel(code: string) {
  await sendRound2Intel(code);
  await advanceAfterIntel(code);
}

export async function nextPictionaryRound(code: string) {
  const room = await readRoom(code);
  requireOpenGames(room);
  const game = currentRound2Game(room);
  if (!game || game.scoring !== "pictionary") throw new Error("This is not pictionary.");
  const result = room.round2?.[game.id];
  if (!result?.pictionaryRoundGranted) throw new Error("Send names for this drawing first.");
  const nextIndex = currentPictionaryIndex(room, game) + 1;
  if (nextIndex >= pictionaryRoundCount(game)) throw new Error("Pictionary is finished.");
  await dealPictionary(code, room, game.id, nextIndex);
}

export async function startGameTimer(code: string) {
  const room = await readRoom(code);
  const seconds = requirePhaseTimer(room);
  const current = room.timer ?? idleTimer(seconds);
  const remaining = timerRemainingMs(current);
  if (remaining <= 0) throw new Error("Reset the timer first.");
  await set(ref(database(), `rooms/${code}/timer`), {
    durationMs: current.durationMs || seconds * 1000,
    remainingMs: remaining,
    running: true,
    startedAt: Date.now(),
    ended: false,
  });
}

export async function pauseGameTimer(code: string) {
  const room = await readRoom(code);
  requirePhaseTimer(room);
  if (!room.timer) return;
  await set(ref(database(), `rooms/${code}/timer`), {
    durationMs: room.timer.durationMs,
    remainingMs: timerRemainingMs(room.timer),
    running: false,
    ended: Boolean(room.timer.ended),
  });
}

export async function resetGameTimer(code: string) {
  const room = await readRoom(code);
  const seconds = requirePhaseTimer(room);
  await set(ref(database(), `rooms/${code}/timer`), timerWrite(idleTimer(seconds)));
}

export async function endGameTimer(code: string, early = false) {
  const room = await readRoom(code);
  if (!phaseTimerSeconds(room) || !room.timer) return;
  if (!early && timerRemainingMs(room.timer) > 0 && room.timer.running) return;
  await set(ref(database(), `rooms/${code}/timer`), {
    durationMs: room.timer.durationMs,
    remainingMs: 0,
    running: false,
    ended: true,
  });
}

function huntNamePrompt(doubleCount: number | undefined): string {
  return doubleCount === 1 ? "Name the double agent" : `Name the ${doubleCount ?? ""} double agents`.trim();
}

export async function nextPhase(code: string, room: Room) {
  const phase = room.phase;
  const players = registeredPlayers(room);
  if (phase === "round1") {
    await set(ref(database(), `rooms/${code}/timer`), null);
    return update(ref(database(), `rooms/${code}`), {
      status: "live",
      phase: "round2",
      round: 2,
      prompt: PHASE_PROMPTS.round2,
      danceDone: null,
    });
  }
  if (phase === "round2") {
    if (!room.danceDone) throw new Error("Tap Dance done when the song ends.");
    await prepareGame(code, room, 0);
    return;
  }
  if (phase === "round3") {
    if (!room.huntOpen) {
      const game = currentRound2Game(room);
      if (game && !round2GameReady(room, game)) {
        throw new Error("Mark the winners and send intel to start the next game.");
      }
      const nextIndex = (room.gameIndex ?? 0) + 1;
      if (game && nextIndex < ROUND2_GAMES.length) {
        await prepareGame(code, room, nextIndex);
        return;
      }
      await clearDrawWords(code, room);
      return update(ref(database(), `rooms/${code}`), {
        huntOpen: true,
        prompt: huntNamePrompt(room.doubleCount),
        timer: null,
      });
    }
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
  if (phase === "reveal") return setPhase(code, "vote", 3);
  if (phase === "vote") {
    const doubles = room.reveal?.doubles ?? (await loadDoubles(code, players));
    const results = buildResults(players, doubles);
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

export async function removeLobbyPlayer(code: string, uid: string) {
  const room = await readRoom(code);
  if (room.phase !== "lobby") throw new Error("Players can only be removed in the lobby.");
  if (!room.players?.[uid]) throw new Error("That agent is already gone.");
  await update(ref(database()), {
    [`rooms/${code}/players/${uid}`]: null,
    [`secrets/${code}/agents/${uid}`]: null,
  });
}

export async function clearStuckHandshakes(code: string) {
  const room = await readRoom(code);
  if (room.phase !== "round1") throw new Error("Conversations can only be cleared during round 1.");
  await update(ref(database(), `rooms/${code}`), {
    handshakes: null,
    active: null,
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
  if (room.players[user.uid]?.asked?.[targetUid] || room.players[targetUid]?.asked?.[user.uid]) {
    throw new Error("You already asked them.");
  }
  if (contacted(room, user.uid, targetUid)) throw new Error("You already checked them.");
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

export async function cancelAsk(code: string) {
  const user = await ensureUser();
  const room = await readRoom(code);
  if (room.phase !== "round1") throw new Error("Round 1 is over.");
  const targetUid = Object.entries(room.handshakes ?? {}).find(([, handshake]) => handshake.from === user.uid)?.[0];
  const handshake = targetUid ? room.handshakes?.[targetUid] : undefined;
  if (!targetUid || !handshake) throw new Error("No question to cancel.");
  if (handshake.status !== "pending") throw new Error("Wait until they answer, then mark it answered.");
  await update(ref(database()), {
    [`rooms/${code}/handshakes/${targetUid}`]: null,
    [`rooms/${code}/active/${user.uid}`]: null,
    [`rooms/${code}/active/${targetUid}`]: null,
  });
}

export async function leaveAsk(code: string) {
  const user = await ensureUser();
  const room = await readRoom(code);
  if (room.phase !== "round1") throw new Error("Round 1 is over.");
  const handshake = room.handshakes?.[user.uid];
  if (!handshake || handshake.status !== "accepted") throw new Error("No conversation to leave.");
  await update(ref(database()), {
    [`rooms/${code}/handshakes/${user.uid}`]: null,
    [`rooms/${code}/active/${user.uid}`]: null,
    [`rooms/${code}/active/${handshake.from}`]: null,
  });
}

async function writeCheck(code: string, viewerUid: string, targetUid: string, reveal: boolean) {
  await set(ref(database(), `proofs/${code}/seen/${viewerUid}/${targetUid}`), true);
  const role = await readRole(code, targetUid);
  const updates: Record<string, unknown> = {
    [`secrets/${code}/agents/${viewerUid}/checks/${targetUid}`]: role,
  };
  if (reveal) {
    updates[`secrets/${code}/agents/${viewerUid}/pendingIntel`] = {
      kind: "check",
      target: targetUid,
      role,
    } satisfies IntelReveal;
  }
  await update(ref(database()), updates);
}

export async function recordContactIntel(code: string, targetUid: string) {
  const user = await ensureUser();
  const room = await readRoom(code);
  if (!contacted(room, user.uid, targetUid)) throw new Error("Finish the conversation first.");
  const secret = await readSecret(code, user.uid);
  if (secret?.checks?.[targetUid]) return;
  await writeCheck(code, user.uid, targetUid, true);
}

export async function completeAsk(code: string) {
  const user = await ensureUser();
  const room = await readRoom(code);
  const targetUid = Object.entries(room.handshakes ?? {}).find(([, handshake]) => handshake.from === user.uid)?.[0];
  const handshake = targetUid ? room.handshakes?.[targetUid] : undefined;
  if (!targetUid || !handshake || handshake.status !== "accepted") {
    throw new Error("Wait until they accept, then mark it answered.");
  }
  await update(ref(database()), {
    [`rooms/${code}/handshakes/${targetUid}`]: null,
    [`rooms/${code}/active/${user.uid}`]: null,
    [`rooms/${code}/active/${targetUid}`]: null,
    [`rooms/${code}/players/${user.uid}/asked/${targetUid}`]: true,
    [`rooms/${code}/contacts/${pairKey(user.uid, targetUid)}`]: true,
  });
  await recordContactIntel(code, targetUid);
}

export async function markDanceDone(code: string) {
  const room = await readRoom(code);
  if (room.phase !== "round2") throw new Error("The dance is over.");
  if (room.danceDone) return;
  await update(ref(database(), `rooms/${code}`), {
    danceDone: true,
    dancePlaying: null,
    prompt: DANCE_SELECT_PROMPT,
  });
}

export async function setDancePlaying(code: string, playing: boolean) {
  await set(ref(database(), `rooms/${code}/dancePlaying`), playing ? true : null);
}

export async function setDanceMark(code: string, targetUid: string, marked: boolean) {
  const user = await ensureUser();
  const room = await readRoom(code);
  if (room.phase !== "round2") throw new Error("The dance is over.");
  if (!room.danceDone) throw new Error("Wait until the dance is done.");
  if (targetUid === user.uid || !room.players?.[targetUid]) return;
  const marks = room.players[user.uid]?.danceMarks ?? {};
  if (marked && !marks[targetUid] && Object.keys(marks).length >= DANCE_PARTNER_MAX) return;
  await set(ref(database(), `rooms/${code}/players/${user.uid}/danceMarks/${targetUid}`), marked ? true : null);
}

export async function recordDanceIntel(code: string) {
  const user = await ensureUser();
  const room = await readRoom(code);
  if (room.phase !== "round2") throw new Error("The dance is over.");
  if (!room.danceDone) throw new Error("Wait until the dance is done.");
  const marks = room.players?.[user.uid]?.danceMarks ?? {};
  const secret = await readSecret(code, user.uid);
  for (const targetUid of Object.keys(marks)) {
    if (!danceMatched(room, user.uid, targetUid)) continue;
    if (secret?.checks?.[targetUid]) continue;
    try {
      await writeCheck(code, user.uid, targetUid, false);
    } catch (err) {
      const latest = await readRoom(code);
      if (latest.phase === "round2" && danceMatched(latest, user.uid, targetUid)) throw err;
    }
  }
}

export async function dismissIntel(code: string) {
  const user = await ensureUser();
  await set(ref(database(), `secrets/${code}/agents/${user.uid}/pendingIntel`), null);
}

export async function submitHuntGuesses(code: string, targetUids: string[], playerCount: number, doubleCount?: number) {
  const unique = [...new Set(targetUids)];
  const needed = huntPickCount(doubleCount, playerCount);
  if (unique.length !== needed) {
    throw new Error(needed === 1 ? "Pick 1 double agent." : `Pick ${needed} double agents.`);
  }
  const user = await ensureUser();
  if (unique.includes(user.uid)) throw new Error("You cannot pick yourself.");
  const room = await readRoom(code);
  if (room.phase !== "round3" || !room.huntOpen) throw new Error("Wait until the hunt opens.");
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
