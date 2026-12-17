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
import type { ConnectedPlayer, PlayerRecord, Room } from "../types";
import { auth, configError, db } from "./firebase";

const HOST_ROOM_KEY = "party.hostRoom";
const PLAYER_KEY = "party.player";
const ROOM_TTL_MS = 24 * 60 * 60 * 1000;
const LETTERS = "ABCDEFGHIJKLMNOPQRSTUVWXYZ";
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
  if (!trimmed || trimmed.length > 24) {
    throw new Error("Use a display name between 1 and 24 characters.");
  }
  return trimmed;
}

function randomCode(): string {
  const bytes = new Uint8Array(4);
  crypto.getRandomValues(bytes);
  return Array.from(bytes, (byte) => LETTERS[byte % 26]).join("");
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
        prompt: "Waiting for the host",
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
    const existing = sessionStorage.getItem(HOST_ROOM_KEY);
    if (existing && /^[A-Z]{4}$/.test(existing) && !isBlockedCode(existing)) {
      const snap = await get(ref(database(), `rooms/${existing}`));
      const room = snap.val() as Room | null;
      if (room?.hostUid === user.uid && !isExpired(room.createdAt)) return existing;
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

export function subscribeRoom(
  code: string,
  onRoom: (room: Room | null) => void,
  onError: (message: string) => void,
): Unsubscribe {
  return onValue(
    ref(database(), `rooms/${code}`),
    (snap) => {
      onRoom(snap.exists() ? (snap.val() as Room) : null);
    },
    (error) => onError(error.message),
  );
}

export function connectedPlayers(room: Room | null): ConnectedPlayer[] {
  if (!room?.players) return [];
  return Object.entries(room.players)
    .filter((entry): entry is [string, PlayerRecord] => Boolean(entry[1]?.connected && entry[1]?.name))
    .map(([uid, player]) => ({ uid, name: player.name, joinedAt: player.joinedAt }))
    .sort((a, b) => a.joinedAt - b.joinedAt || a.name.localeCompare(b.name));
}

export async function joinRoom(code: string, name: string): Promise<PlayerSession> {
  const roomCode = cleanCode(code);
  const displayName = cleanName(name);
  const user = await ensureUser();
  const roomSnap = await get(ref(database(), `rooms/${roomCode}`));
  if (!roomSnap.exists()) throw new Error("That room code doesn't exist.");
  const room = roomSnap.val() as Room;
  if (isExpired(room.createdAt)) throw new Error("That room has expired.");
  const playerRef = ref(database(), `rooms/${roomCode}/players/${user.uid}`);
  const existingPlayer = room.players?.[user.uid];
  const player: PlayerRecord = {
    name: displayName,
    connected: true,
    joinedAt: typeof existingPlayer?.joinedAt === "number" ? existingPlayer.joinedAt : Date.now(),
  };
  await set(playerRef, player);
  const disconnect = onDisconnect(playerRef);
  await disconnect.cancel().catch(() => undefined);
  await disconnect.update({ connected: false });
  const session = { code: roomCode, name: displayName };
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

export function startRound(code: string) {
  return update(ref(database(), `rooms/${code}`), {
    status: "live",
    phase: "round",
    round: 1,
    prompt: "Round 1",
  });
}

export function nextRound(code: string, currentRound: number) {
  const round = currentRound + 1;
  return update(ref(database(), `rooms/${code}`), {
    status: "live",
    phase: "round",
    round,
    prompt: `Round ${round}`,
  });
}

export function endRoom(code: string) {
  return update(ref(database(), `rooms/${code}`), {
    status: "ended",
    phase: "ended",
    prompt: "That's the game",
  });
}
