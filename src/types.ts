export type RoomStatus = "lobby" | "live" | "ended";

export type RoomPhase =
  | "lobby"
  | "round1"
  | "round2"
  | "round3"
  | "reveal"
  | "vote"
  | "awards"
  | "ended";

export type VoteCategory = "dressed" | "actor" | "sidekick" | "cover";

export type AgentRole = "spy" | "double";

export type PlayerVotes = Partial<Record<VoteCategory, string>>;

export type HandshakeStatus = "pending" | "accepted";

export type Handshake = {
  from: string;
  status: HandshakeStatus;
  question: string;
  createdAt: number;
};

export type IntelReveal = {
  kind: "check" | "loyal";
  target?: string;
  role?: AgentRole;
  names?: Record<string, true>;
};

export type PlayerRecord = {
  name: string;
  photo: string;
  connected: boolean;
  joinedAt: number;
  asked?: Record<string, true>;
  danceMarks?: Record<string, true>;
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
  hunters: ScoreRow[];
  dressed: AwardResult[];
  actor: AwardResult[];
  sidekick: AwardResult[];
  cover: AwardResult[];
};

export type RoomReveal = {
  message: string;
  doubles: Record<string, true>;
};

export type Round2Scoring = "accuracy" | "places" | "pictionary" | "winners";

export type Round2Game = {
  id: string;
  title: string;
  rules: string;
  scoring: Round2Scoring;
  timerSeconds?: number;
  pictionaryRounds?: number;
};

export type Round2Result = {
  granted?: true;
  misses?: Record<string, number>;
  places?: Record<string, number>;
  winnerTeams?: Record<string, true>;
  pictionaryIndex?: number;
  pictionaryDrawers?: Record<string, string>;
  pictionaryDrawn?: Record<string, true>;
  pictionaryUsedWords?: Record<string, true>;
  pictionaryWinner?: string;
  pictionaryRoundGranted?: true;
};

export type RoomTimer = {
  durationMs: number;
  remainingMs: number;
  running: boolean;
  startedAt: number | null;
  ended?: boolean;
};

export type Room = {
  hostUid: string;
  status: RoomStatus;
  phase: RoomPhase;
  round: number;
  prompt: string;
  createdAt: number;
  doubleCount?: number;
  teams?: Record<string, Record<string, true>>;
  contacts?: Record<string, true>;
  handshakes?: Record<string, Handshake>;
  active?: Record<string, string>;
  gameIndex?: number;
  round2?: Record<string, Round2Result>;
  timer?: RoomTimer | null;
  danceDone?: boolean;
  dancePlaying?: boolean;
  huntOpen?: boolean;
  reveal?: RoomReveal;
  results?: RoomResults;
  players?: Record<string, PlayerRecord>;
};

export type ConnectedPlayer = {
  uid: string;
  name: string;
  photo: string;
  connected: boolean;
  joinedAt: number;
  asked: Record<string, true>;
  danceMarks: Record<string, true>;
  huntGuesses: Record<string, true>;
  votes: PlayerVotes;
};

export type AgentSecret = {
  code: string;
  role?: AgentRole;
  checks?: Record<string, AgentRole>;
  loyals?: Record<string, true>;
  pendingIntel?: IntelReveal;
  drawWord?: string;
};

export type StationSecrets = Record<string, string>;
