export type RoomStatus = "lobby" | "live" | "ended";

export type RoomPhase =
  | "lobby"
  | "round1"
  | "round2"
  | "dance"
  | "round3"
  | "reveal"
  | "parade"
  | "vote"
  | "awards"
  | "ended";

export type VoteCategory = "dressed" | "actor" | "sidekick" | "cover";

export type AgentRole = "spy" | "double";

export type PlayerVotes = Partial<Record<VoteCategory, string>>;

export type PlayerRecord = {
  name: string;
  photo: string;
  connected: boolean;
  joinedAt: number;
  interviews?: Record<string, true>;
  stations?: Record<string, true>;
  huntGuesses?: Record<string, true>;
  votes?: PlayerVotes;
};

export type ScoreRow = {
  uid: string;
  name: string;
  photo: string;
  score: number;
};

export type AwardResult = {
  uid: string;
  name: string;
  photo: string;
  votes: number;
};

export type RoomResults = {
  mixer: ScoreRow[];
  stations: ScoreRow[];
  overall: ScoreRow[];
  dressed: AwardResult[];
  actor: AwardResult[];
  sidekick: AwardResult[];
  cover: AwardResult[];
};

export type RoomReveal = {
  message: string;
  doubles: Record<string, true>;
};

export type Room = {
  hostUid: string;
  status: RoomStatus;
  phase: RoomPhase;
  round: number;
  prompt: string;
  createdAt: number;
  contacts?: Record<string, Record<string, string>>;
  reveal?: RoomReveal;
  results?: RoomResults;
  players?: Record<string, PlayerRecord>;
};

export type ConnectedPlayer = {
  uid: string;
  name: string;
  photo: string;
  joinedAt: number;
  interviews: Record<string, true>;
  stations: Record<string, true>;
  huntGuesses: Record<string, true>;
  votes: PlayerVotes;
};

export type AgentSecret = {
  code: string;
  role?: AgentRole;
  clue?: string;
};

export type StationSecrets = Record<string, string>;
