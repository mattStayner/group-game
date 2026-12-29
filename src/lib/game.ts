import {
  AWARD_SHOWS,
  BOOK_NAMES,
  CANDY_MAX,
  GROUP_COUNT,
  ICEBREAKERS,
  ROUND1_TIMER_SECONDS,
  ROUND2_GAMES,
  TALK_MAX,
  VOTE_CATEGORIES,
  VOTE_PICK_MAX,
} from "./content";
import type {
  AgentRole,
  AgentSecret,
  AwardResult,
  ConnectedPlayer,
  Handshake,
  Room,
  RoomResults,
  Round2Game,
  ScoreRow,
  VoteCategory,
} from "../types";

export { shuffle };

const AWARD_BEATS = 4;
const BOOK_NAME_SET = new Set(BOOK_NAMES.map((name) => name.toLowerCase()));

function shuffle<T>(items: T[]): T[] {
  const next = [...items];
  for (let index = next.length - 1; index > 0; index -= 1) {
    const swap = Math.floor(Math.random() * (index + 1));
    [next[index], next[swap]] = [next[swap], next[index]];
  }
  return next;
}

export function pairKey(left: string, right: string): string {
  return left < right ? `${left}~${right}` : `${right}~${left}`;
}

export function isBookName(name: string): boolean {
  return BOOK_NAME_SET.has(name.trim().toLowerCase());
}

export function canonicalBookName(name: string): string | null {
  const needle = name.trim().toLowerCase();
  return BOOK_NAMES.find((item) => item.toLowerCase() === needle) ?? null;
}

export function unusedBookNames(players: { name: string }[]): string[] {
  const taken = new Set(players.map((player) => player.name.trim().toLowerCase()));
  return BOOK_NAMES.filter((name) => !taken.has(name.toLowerCase()));
}

export function doubleCountFor(playerCount: number): number {
  if (playerCount >= 30) return 4;
  if (playerCount >= 16) return 3;
  if (playerCount >= 8) return 2;
  return Math.max(1, Math.min(2, playerCount - 1));
}

export function teamIdFor(teams: Room["teams"], uid: string): string | null {
  if (!teams) return null;
  for (const [teamId, members] of Object.entries(teams)) {
    if (members?.[uid]) return teamId;
  }
  return null;
}

export function teamMemberIds(teams: Room["teams"], teamId: string | null): string[] {
  if (!teams || !teamId) return [];
  return Object.keys(teams[teamId] ?? {});
}

export function handshakeTarget(room: Room, uid: string): string | null {
  const locked = room.active?.[uid];
  if (locked) return locked;
  const incoming = room.handshakes?.[uid];
  if (incoming) return incoming.from;
  const outgoing = Object.entries(room.handshakes ?? {}).find(([, handshake]) => handshake.from === uid);
  return outgoing?.[0] ?? null;
}

export function bothAnswered(handshake: Handshake, askeeUid: string): boolean {
  return handshake.status === "accepted" && Boolean(handshake.answered?.[handshake.from] && handshake.answered?.[askeeUid]);
}

export function contacted(room: Room, left: string, right: string): boolean {
  return Boolean(room.contacts?.[pairKey(left, right)]);
}

export function talkCount(room: Room, uid: string): number {
  const partners = new Set<string>(Object.keys(room.players?.[uid]?.asked ?? {}));
  for (const pair of Object.keys(room.contacts ?? {})) {
    const split = pair.indexOf("~");
    if (split < 0) continue;
    const left = pair.slice(0, split);
    const right = pair.slice(split + 1);
    if (left === uid) partners.add(right);
    else if (right === uid) partners.add(left);
  }
  return partners.size;
}

export function talkCapped(room: Room, uid: string): boolean {
  return talkCount(room, uid) >= TALK_MAX;
}

export function danceMatched(room: Room, left: string, right: string): boolean {
  return Boolean(room.players?.[left]?.danceMarks?.[right] && room.players?.[right]?.danceMarks?.[left]);
}

export function pickHandshakeQuestion(): string {
  return ICEBREAKERS[Math.floor(Math.random() * ICEBREAKERS.length)] ?? ICEBREAKERS[0];
}

export function sameTeam(teams: Room["teams"], left: string, right: string): boolean {
  const teamId = teamIdFor(teams, left);
  return Boolean(teamId && teamId === teamIdFor(teams, right));
}

export function groupNumberFor(teams: Room["teams"], uid: string): number | null {
  const teamId = teamIdFor(teams, uid);
  if (!teamId) return null;
  const groupNumber = Number(teamId.replace("t", ""));
  return Number.isFinite(groupNumber) ? groupNumber : null;
}

export function assignTeams(players: ConnectedPlayer[]): Record<string, Record<string, true>> {
  const teams: Record<string, Record<string, true>> = {};
  if (players.length < 2) return teams;
  const shuffled = shuffle(players);
  const groupCount = shuffled.length >= GROUP_COUNT
    ? GROUP_COUNT
    : Math.max(1, Math.floor(shuffled.length / 2));
  const base = Math.floor(shuffled.length / groupCount);
  const extra = shuffled.length % groupCount;
  let cursor = 0;
  for (let index = 0; index < groupCount; index += 1) {
    const size = base + (index < extra ? 1 : 0);
    const teamId = `t${index + 1}`;
    const members: Record<string, true> = {};
    for (let offset = 0; offset < size; offset += 1) {
      members[shuffled[cursor].uid] = true;
      cursor += 1;
    }
    teams[teamId] = members;
  }
  return teams;
}

export function assignRoles(players: ConnectedPlayer[], doubleCount: number): {
  roles: Record<string, AgentRole>;
  doubles: Record<string, true>;
} {
  const shuffled = shuffle(players);
  const count = Math.min(doubleCount, Math.max(0, shuffled.length - 1));
  const roles: Record<string, AgentRole> = {};
  const doubles: Record<string, true> = {};
  shuffled.forEach((player, index) => {
    const isDouble = index < count;
    roles[player.uid] = isDouble ? "double" : "spy";
    if (isDouble) doubles[player.uid] = true;
  });
  return { roles, doubles };
}

export function currentRound2Game(room: Room): Round2Game | null {
  if (ROUND2_GAMES.length === 0) return null;
  const index = Math.max(0, Math.floor(room.gameIndex ?? 0));
  return ROUND2_GAMES[index] ?? null;
}

export function teamIdsOf(room: Room): string[] {
  return Object.keys(room.teams ?? {}).sort();
}

export function accuracyNames(misses: number): number {
  return Math.max(0, 6 - Math.max(0, Math.floor(misses)));
}

export function countMaxFor(game: Round2Game | null): number {
  return game?.countMax ?? CANDY_MAX;
}

export function countNames(count: number, max = CANDY_MAX): number {
  return Math.max(0, Math.min(max, Math.floor(count)));
}

export function placeNames(place: number): number {
  return Math.max(0, 7 - Math.max(1, Math.floor(place)));
}

export function pictionaryRoundCount(game: Round2Game | null): number {
  return game?.pictionaryRounds ?? 0;
}

export function currentPictionaryIndex(room: Room, game: Round2Game | null): number {
  if (!game || game.scoring !== "pictionary") return 0;
  const max = Math.max(0, pictionaryRoundCount(game) - 1);
  return Math.min(max, Math.max(0, Math.floor(room.round2?.[game.id]?.pictionaryIndex ?? 0)));
}

export function timerRemainingMs(timer: Room["timer"], now = Date.now()): number {
  if (!timer) return 0;
  if (!timer.running || !timer.startedAt) return Math.max(0, timer.remainingMs);
  return Math.max(0, timer.remainingMs - (now - timer.startedAt));
}

/** True from the first start until the clock ends, including while paused. */
export function timerInPlay(timer: Room["timer"]): boolean {
  if (!timer || timer.ended) return false;
  return timer.running || (timer.remainingMs > 0 && timer.remainingMs < timer.durationMs);
}

/** Scoring stays hidden until the game's clock ends. */
export function round2ScoringReady(room: Room, game: Round2Game | null): boolean {
  if (!game) return false;
  const result = room.round2?.[game.id];
  if (!game.timerSeconds || room.timer?.ended) return true;
  return Boolean(result?.granted || result?.pictionaryRoundGranted);
}

export function idleTimer(seconds: number): NonNullable<Room["timer"]> {
  const durationMs = Math.max(0, Math.floor(seconds) * 1000);
  return {
    durationMs,
    remainingMs: durationMs,
    running: false,
    startedAt: null,
    ended: false,
  };
}

export function runningTimer(seconds: number, now = Date.now()): NonNullable<Room["timer"]> {
  const durationMs = Math.max(0, Math.floor(seconds) * 1000);
  return {
    durationMs,
    remainingMs: durationMs,
    running: true,
    startedAt: now,
    ended: false,
  };
}

export function timerWrite(timer: NonNullable<Room["timer"]>): Record<string, unknown> {
  const next: Record<string, unknown> = {
    durationMs: timer.durationMs,
    remainingMs: timer.remainingMs,
    running: timer.running,
    ended: Boolean(timer.ended),
  };
  if (timer.startedAt) next.startedAt = timer.startedAt;
  return next;
}

export function round2WinnersMarked(room: Room, game: Round2Game | null): boolean {
  if (!game) return true;
  const result = room.round2?.[game.id];
  const teamIds = teamIdsOf(room);
  if (teamIds.length === 0) return false;
  if (game.scoring === "accuracy") {
    return teamIds.every((teamId) => typeof result?.misses?.[teamId] === "number");
  }
  if (game.scoring === "count") {
    return teamIds.every((teamId) => typeof result?.counts?.[teamId] === "number");
  }
  if (game.scoring === "places") {
    const places = teamIds.map((teamId) => result?.places?.[teamId]);
    if (places.some((place) => typeof place !== "number")) return false;
    return new Set(places).size === teamIds.length;
  }
  if (game.scoring === "pictionary") {
    return true; // Nobody may guess a drawing, so there is always a valid result.
  }
  return teamIds.some((teamId) => Boolean(result?.winnerTeams?.[teamId]));
}

export function round2GameReady(room: Room, game: Round2Game | null): boolean {
  if (!game) return true;
  return Boolean(room.round2?.[game.id]?.granted);
}

export function knownLoyalIds(secret: AgentSecret | null | undefined): Set<string> {
  const known = new Set<string>(Object.keys(secret?.loyals ?? {}));
  for (const [uid, role] of Object.entries(secret?.checks ?? {})) {
    if (role === "spy") known.add(uid);
  }
  return known;
}

export function knownDoubleIds(secret: AgentSecret | null | undefined): Set<string> {
  const known = new Set<string>();
  for (const [uid, role] of Object.entries(secret?.checks ?? {})) {
    if (role === "double") known.add(uid);
  }
  return known;
}

export function pickLoyalNames(
  recipientUid: string,
  count: number,
  players: ConnectedPlayer[],
  roles: Record<string, AgentRole>,
  secret: AgentSecret | null | undefined,
): string[] {
  const knownLoyal = knownLoyalIds(secret);
  const knownDouble = knownDoubleIds(secret);
  const candidates = shuffle(
    players
      .map((player) => player.uid)
      .filter((uid) => uid !== recipientUid && roles[uid] === "spy" && !knownLoyal.has(uid) && !knownDouble.has(uid)),
  );
  return candidates.slice(0, Math.max(0, count));
}

function rankScores(rows: ScoreRow[]): ScoreRow[] {
  return [...rows].sort((a, b) => b.score - a.score || a.name.localeCompare(b.name));
}

function rankedPositive(rows: ScoreRow[]): ScoreRow[] {
  return rankScores(rows).filter((row) => row.score > 0);
}

export function rowValue(row: ScoreRow | AwardResult): number {
  return "score" in row ? row.score : row.votes;
}

export function podiumPlaces(rows: Array<ScoreRow | AwardResult> | null | undefined): {
  first: Array<ScoreRow | AwardResult>;
  second: Array<ScoreRow | AwardResult>;
  third: Array<ScoreRow | AwardResult>;
} {
  const ranked = [...(rows ?? [])]
    .filter((row) => rowValue(row) > 0)
    .sort((a, b) => rowValue(b) - rowValue(a) || a.name.localeCompare(b.name));
  const unique: number[] = [];
  for (const row of ranked) {
    const value = rowValue(row);
    if (unique[unique.length - 1] !== value) unique.push(value);
  }
  const pick = (index: number) =>
    unique[index] === undefined ? [] : ranked.filter((row) => rowValue(row) === unique[index]);
  return { first: pick(0), second: pick(1), third: pick(2) };
}

export function awardShowAt(step: number) {
  const safe = Math.max(0, Math.floor(step));
  const categoryIndex = Math.min(AWARD_SHOWS.length - 1, Math.floor(safe / AWARD_BEATS));
  return {
    categoryIndex,
    beat: safe % AWARD_BEATS,
    show: AWARD_SHOWS[categoryIndex],
  };
}

function placeForBeat(beat: number): 1 | 2 | 3 | null {
  if (beat === 1) return 3;
  if (beat === 2) return 2;
  if (beat === 3) return 1;
  return null;
}

/** Finds the nearest step in one direction, skipping places nobody won. */
function seekAwardStep(step: number, results: RoomResults | undefined, direction: 1 | -1): number | null {
  const last = AWARD_SHOWS.length * AWARD_BEATS - 1;
  let next = Math.max(0, Math.floor(step)) + direction;
  while (next >= 0 && next <= last) {
    const { beat, show } = awardShowAt(next);
    const place = placeForBeat(beat);
    if (place === null) return next;
    const podium = podiumPlaces(results?.[show.id]);
    const rows = place === 3 ? podium.third : place === 2 ? podium.second : podium.first;
    if (rows.length > 0) return next;
    next += direction;
  }
  return null;
}

export function nextAwardStep(step: number, results: RoomResults | undefined): number | null {
  return seekAwardStep(step, results, 1);
}

export function previousAwardStep(step: number, results: RoomResults | undefined): number | null {
  return seekAwardStep(step, results, -1);
}

/** The next step to play without the host, or null once this category is fully revealed. */
export function autoAwardStep(step: number, results: RoomResults | undefined): number | null {
  const next = nextAwardStep(step, results);
  if (next === null || awardShowAt(next).categoryIndex !== awardShowAt(step).categoryIndex) return null;
  return next;
}

export function huntScore(player: ConnectedPlayer, doubles: Record<string, true>): number {
  return Object.keys(player.huntGuesses).filter((uid) => doubles[uid]).length;
}

export function scorePlayers(
  players: ConnectedPlayer[],
  doubles: Record<string, true>,
): { hunters: ScoreRow[] } {
  const hunters = players
    .filter((player) => !doubles[player.uid])
    .map((player) => ({
      uid: player.uid,
      name: player.name,
      photo: player.photo,
      score: huntScore(player, doubles),
    }));
  return { hunters: rankedPositive(hunters) };
}

export function votePickCount(playerCount: number): number {
  return Math.min(VOTE_PICK_MAX, Math.max(0, playerCount - 1));
}

function tallyVotes(players: ConnectedPlayer[], category: VoteCategory): AwardResult[] {
  const counts = new Map<string, number>();
  for (const player of players) {
    const picks = [...new Set(player.votes[category] ?? [])];
    for (const pick of picks) {
      if (!pick || pick === player.uid) continue;
      counts.set(pick, (counts.get(pick) ?? 0) + 1);
    }
  }
  return players
    .map((player) => ({
      uid: player.uid,
      name: player.name,
      photo: player.photo,
      votes: counts.get(player.uid) ?? 0,
    }))
    .filter((row) => row.votes > 0)
    .sort((a, b) => b.votes - a.votes || a.name.localeCompare(b.name));
}

export function buildResults(
  players: ConnectedPlayer[],
  doubles: Record<string, true>,
): RoomResults {
  const scores = scorePlayers(players, doubles);
  return {
    hunters: scores.hunters,
    dressed: tallyVotes(players, "dressed"),
    actor: tallyVotes(players, "actor"),
    cover: tallyVotes(players, "cover"),
  };
}

export function huntPickCount(doubleCount: number | undefined, playerCount: number): number {
  const needed = doubleCount && doubleCount > 0 ? doubleCount : 1;
  return Math.min(needed, Math.max(1, playerCount));
}

export function voteLabel(category: VoteCategory): string {
  return VOTE_CATEGORIES.find((item) => item.id === category)?.label ?? category;
}

export function formatTimer(ms: number): string {
  const total = Math.max(0, Math.ceil(ms / 1000));
  const minutes = Math.floor(total / 60);
  const seconds = total % 60;
  return `${minutes}:${seconds.toString().padStart(2, "0")}`;
}

export function gamesAreOpen(room: Room | null | undefined): boolean {
  return room?.phase === "round3" && !room.huntOpen;
}

export function phaseTimerSeconds(room: Room | null | undefined): number | null {
  if (!room) return null;
  if (room.phase === "round1") return ROUND1_TIMER_SECONDS;
  if (!gamesAreOpen(room)) return null;
  return currentRound2Game(room)?.timerSeconds ?? null;
}

