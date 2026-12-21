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

export type AskOutcome = "ally" | "other";

export type HandshakeStatus = "pending" | "accepted";

export type Handshake = {
  from: string;
  status: HandshakeStatus;
  question: string;
  createdAt: number;
};

export type PlayerReveal = {
  target: string;
  ally: boolean;
};

export type PlayerRecord = {
  name: string;
  photo: string;
  connected: boolean;
  joinedAt: number;
  asked?: Record<string, AskOutcome>;
  reveal?: PlayerReveal;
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
  teams?: Record<string, Record<string, true>>;
  starts?: Record<string, string>;
  finds?: Record<string, Record<string, true>>;
  teamDone?: Record<string, number>;
  handshakes?: Record<string, Handshake>;
  active?: Record<string, string>;
  reveal?: RoomReveal;
  results?: RoomResults;
  players?: Record<string, PlayerRecord>;
};

export type ConnectedPlayer = {
  uid: string;
  name: string;
  photo: string;
  joinedAt: number;
  asked: Record<string, AskOutcome>;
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
