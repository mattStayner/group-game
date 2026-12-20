import {
  CONTACT_COUNT,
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
  RoomResults,
  ScoreRow,
  VoteCategory,
} from "../types";

function shuffle<T>(items: T[]): T[] {
  const next = [...items];
  for (let index = next.length - 1; index > 0; index -= 1) {
    const swap = Math.floor(Math.random() * (index + 1));
    [next[index], next[swap]] = [next[swap], next[index]];
  }
  return next;
}

export function assignContacts(players: ConnectedPlayer[]): Record<string, Record<string, string>> {
  const contacts: Record<string, Record<string, string>> = {};
  if (players.length < 2) return contacts;
  const ring = shuffle(players);
  const take = Math.min(CONTACT_COUNT, ring.length - 1);
  ring.forEach((player, index) => {
    const assigned: Record<string, string> = {};
    for (let offset = 1; offset <= take; offset += 1) {
      const target = ring[(index + offset) % ring.length];
      assigned[target.uid] = ICEBREAKERS[(index + offset) % ICEBREAKERS.length];
    }
    contacts[player.uid] = assigned;
  });
  return contacts;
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

function topTied(rows: ScoreRow[]): ScoreRow[] {
  const ranked = rankScores(rows);
  if (ranked.length === 0) return [];
  return ranked.filter((row) => row.score === ranked[0].score && row.score > 0);
}

export function huntScore(player: ConnectedPlayer, doubles: Record<string, true>): number {
  return Object.keys(player.huntGuesses).filter((uid) => doubles[uid]).length;
}

export function scorePlayers(
  players: ConnectedPlayer[],
  doubles: Record<string, true>,
): { mixer: ScoreRow[]; stations: ScoreRow[]; overall: ScoreRow[] } {
  const mixer = players.map((player) => ({
    uid: player.uid,
    name: player.name,
    photo: player.photo,
    score: countTrue(player.interviews),
  }));
  const stations = players.map((player) => ({
    uid: player.uid,
    name: player.name,
    photo: player.photo,
    score: countTrue(player.stations),
  }));
  const overall = players.map((player) => ({
    uid: player.uid,
    name: player.name,
    photo: player.photo,
    score: countTrue(player.interviews) * 10 + countTrue(player.stations) * 15 + huntScore(player, doubles) * 20,
  }));
  return {
    mixer: topTied(mixer),
    stations: topTied(stations),
    overall: topTied(overall),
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
  if (rows.length === 0) return [];
  return rows.filter((row) => row.votes === rows[0].votes);
}

export function buildResults(players: ConnectedPlayer[], doubles: Record<string, true>): RoomResults {
  const scores = scorePlayers(players, doubles);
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
