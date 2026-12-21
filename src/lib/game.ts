import {
  AWARD_SHOWS,
  DOUBLE_AGENT_COUNT,
  DOUBLE_CLUES,
  ICEBREAKERS,
  STATION_IDS,
  TRUE_CLUES,
  VOTE_CATEGORIES,
} from "./content";
import type {
  AgentRole,
  AwardResult,
  ConnectedPlayer,
  Room,
  RoomResults,
  ScoreRow,
  VoteCategory,
} from "../types";

const AWARD_BEATS = 4;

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

export function neededPairCount(memberCount: number): number {
  return memberCount < 2 ? 0 : (memberCount * (memberCount - 1)) / 2;
}

export function foundPairCount(room: Room, teamId: string | null): number {
  if (!teamId) return 0;
  return Object.keys(room.finds?.[teamId] ?? {}).length;
}

export function pairFound(room: Room, left: string, right: string): boolean {
  const teamId = teamIdFor(room.teams, left);
  if (!teamId || teamId !== teamIdFor(room.teams, right)) return false;
  return Boolean(room.finds?.[teamId]?.[pairKey(left, right)]);
}

export function teamComplete(room: Room, teamId: string | null): boolean {
  const members = teamMemberIds(room.teams, teamId);
  return members.length >= 2 && foundPairCount(room, teamId) >= neededPairCount(members.length);
}

export function foundTeammates(room: Room, uid: string): string[] {
  const teamId = teamIdFor(room.teams, uid);
  return teamMemberIds(room.teams, teamId).filter((memberId) => memberId !== uid && pairFound(room, uid, memberId));
}

export function sameTeam(room: Room, left: string, right: string): boolean {
  const teamId = teamIdFor(room.teams, left);
  return Boolean(teamId && teamId === teamIdFor(room.teams, right));
}

export function handshakeTarget(room: Room, uid: string): string | null {
  const locked = room.active?.[uid];
  if (locked) return locked;
  const incoming = room.handshakes?.[uid];
  if (incoming) return incoming.from;
  const outgoing = Object.entries(room.handshakes ?? {}).find(([, handshake]) => handshake.from === uid);
  return outgoing?.[0] ?? null;
}

export function pickHandshakeQuestion(): string {
  return ICEBREAKERS[Math.floor(Math.random() * ICEBREAKERS.length)] ?? ICEBREAKERS[0];
}

export function assignTeams(players: ConnectedPlayer[]): {
  teams: Record<string, Record<string, true>>;
  starts: Record<string, string>;
} {
  const teams: Record<string, Record<string, true>> = {};
  const starts: Record<string, string> = {};
  if (players.length < 2) return { teams, starts };
  const shuffled = shuffle(players);
  const groupCount = Math.min(STATION_IDS.length, Math.max(1, Math.floor(shuffled.length / 2)));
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
    starts[teamId] = STATION_IDS[index % STATION_IDS.length];
  }
  return { teams, starts };
}

export function assignRoles(players: ConnectedPlayer[]): {
  roles: Record<string, AgentRole>;
  clues: Record<string, string>;
  doubles: Record<string, true>;
} {
  const shuffled = shuffle(players);
  const doubleCount = Math.min(DOUBLE_AGENT_COUNT, Math.max(0, shuffled.length - 1));
  const roles: Record<string, AgentRole> = {};
  const clues: Record<string, string> = {};
  const doubles: Record<string, true> = {};
  shuffled.forEach((player, index) => {
    const isDouble = index < doubleCount;
    roles[player.uid] = isDouble ? "double" : "spy";
    clues[player.uid] = isDouble
      ? DOUBLE_CLUES[index % DOUBLE_CLUES.length]
      : TRUE_CLUES[index % TRUE_CLUES.length];
    if (isDouble) doubles[player.uid] = true;
  });
  return { roles, clues, doubles };
}

function countTrue(record: Record<string, true> | undefined): number {
  return record ? Object.keys(record).length : 0;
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

export function nextAwardStep(step: number, results: RoomResults | undefined): number | null {
  const last = AWARD_SHOWS.length * AWARD_BEATS - 1;
  let next = Math.max(0, Math.floor(step)) + 1;
  while (next <= last) {
    const { beat, show } = awardShowAt(next);
    const place = placeForBeat(beat);
    if (place === null) return next;
    const podium = podiumPlaces(results?.[show.id]);
    const rows = place === 3 ? podium.third : place === 2 ? podium.second : podium.first;
    if (rows.length > 0) return next;
    next += 1;
  }
  return null;
}

export function huntScore(player: ConnectedPlayer, doubles: Record<string, true>): number {
  return Object.keys(player.huntGuesses).filter((uid) => doubles[uid]).length;
}

function finishedTeams(room: Room): Array<[string, number]> {
  return Object.entries(room.teamDone ?? {})
    .filter(([teamId, finishedAt]) => typeof finishedAt === "number" && teamComplete(room, teamId))
    .sort((left, right) => left[1] - right[1] || left[0].localeCompare(right[0]));
}

function mixerScore(room: Room, uid: string): number {
  const teamId = teamIdFor(room.teams, uid);
  if (!teamId) return 0;
  const finished = finishedTeams(room);
  const finishIndex = finished.findIndex(([id]) => id === teamId);
  if (finishIndex >= 0) return 100 - finishIndex;
  return foundPairCount(room, teamId);
}

export function scorePlayers(
  players: ConnectedPlayer[],
  doubles: Record<string, true>,
  room: Room,
): { mixer: ScoreRow[]; stations: ScoreRow[]; overall: ScoreRow[] } {
  const mixer = players.map((player) => ({
    uid: player.uid,
    name: player.name,
    photo: player.photo,
    score: mixerScore(room, player.uid),
  }));
  const stations = players.map((player) => ({
    uid: player.uid,
    name: player.name,
    photo: player.photo,
    score: countTrue(player.stations),
  }));
  const overall = players.map((player) => {
    const teamId = teamIdFor(room.teams, player.uid);
    const mixerPoints = teamComplete(room, teamId) ? 40 : foundPairCount(room, teamId) * 5;
    return {
      uid: player.uid,
      name: player.name,
      photo: player.photo,
      score: mixerPoints + countTrue(player.stations) * 15 + huntScore(player, doubles) * 20,
    };
  });
  return {
    mixer: rankedPositive(mixer),
    stations: rankedPositive(stations),
    overall: rankedPositive(overall),
  };
}

function tallyVotes(players: ConnectedPlayer[], category: VoteCategory): AwardResult[] {
  const counts = new Map<string, number>();
  for (const player of players) {
    const pick = player.votes[category];
    if (!pick || pick === player.uid) continue;
    counts.set(pick, (counts.get(pick) ?? 0) + 1);
  }
  const rows = players
    .map((player) => ({
      uid: player.uid,
      name: player.name,
      photo: player.photo,
      votes: counts.get(player.uid) ?? 0,
    }))
    .filter((row) => row.votes > 0)
    .sort((a, b) => b.votes - a.votes || a.name.localeCompare(b.name));
  return rows;
}

export function buildResults(
  players: ConnectedPlayer[],
  doubles: Record<string, true>,
  room: Room,
): RoomResults {
  const scores = scorePlayers(players, doubles, room);
  return {
    mixer: scores.mixer,
    stations: scores.stations,
    overall: scores.overall,
    dressed: tallyVotes(players, "dressed"),
    actor: tallyVotes(players, "actor"),
    sidekick: tallyVotes(players, "sidekick"),
    cover: tallyVotes(players, "cover"),
  };
}

export function huntPickCount(playerCount: number): number {
  return Math.min(DOUBLE_AGENT_COUNT, Math.max(1, playerCount - 1));
}

export function stationLabel(stationId: string): string {
  const index = STATION_IDS.indexOf(stationId as (typeof STATION_IDS)[number]);
  return index >= 0 ? `Station ${index + 1}` : stationId;
}

export function voteLabel(category: VoteCategory): string {
  return VOTE_CATEGORIES.find((item) => item.id === category)?.label ?? category;
}
