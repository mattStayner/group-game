import { currentPictionaryIndex } from "./game";
import type { Room, RoomPhase, Round2Game } from "../types";

export const MISSION_TRACKS = {
  long: { src: "/mission_impossible.mp3", title: "Mission Impossible (long)" },
  original: { src: "/mission_impossible.m4a", title: "Mission Impossible (original)" },
  pink: { src: "/pink_panther.mp3", title: "Pink Panther" },
  secret: { src: "/secret_agent_man.mp3", title: "Secret Agent Man" },
  tooLittle: { src: "/the_man_who_knew_too_little.mp3", title: "The Man Who Knew Too Little" },
  anahita: { src: "/anahita.mp3", title: "Anahita" },
} as const;

export type MissionTrack = (typeof MISSION_TRACKS)[keyof typeof MISSION_TRACKS];

const PICTIONARY_TRACKS: MissionTrack[] = [
  MISSION_TRACKS.pink,
  MISSION_TRACKS.tooLittle,
  MISSION_TRACKS.anahita,
  MISSION_TRACKS.secret,
  MISSION_TRACKS.pink,
  MISSION_TRACKS.tooLittle,
  MISSION_TRACKS.anahita,
];

const GAME_TRACKS: Record<string, MissionTrack> = {
  tower: MISSION_TRACKS.pink,
  candy: MISSION_TRACKS.long,
  pictures: MISSION_TRACKS.pink,
};

const LOBBY_TRACKS: MissionTrack[] = [
  MISSION_TRACKS.long,
  MISSION_TRACKS.secret,
  MISSION_TRACKS.pink,
  MISSION_TRACKS.tooLittle,
];

export function missionTrack(
  phase: RoomPhase,
  room: Room | null,
  game: Round2Game | null,
): MissionTrack | null {
  return missionTracks(phase, room, game)[0] ?? null;
}

export function missionTracks(
  phase: RoomPhase,
  room: Room | null,
  game: Round2Game | null,
): MissionTrack[] {
  if (phase === "lobby") return LOBBY_TRACKS;
  if (phase === "briefing" || phase === "names") return [MISSION_TRACKS.original];
  if (phase === "round1") return [MISSION_TRACKS.secret];
  if (phase === "round3" && game?.id === "dice") return [MISSION_TRACKS.long];
  if (phase !== "round3" || !game?.timerSeconds) return [];
  if (game.id === "pictionary") {
    if (!room) return [PICTIONARY_TRACKS[0]];
    return [PICTIONARY_TRACKS[currentPictionaryIndex(room, game)] ?? MISSION_TRACKS.pink];
  }
  const track = GAME_TRACKS[game.id];
  return track ? [track] : [];
}
