export type RoomStatus = "lobby" | "live" | "ended";
export type RoomPhase = "lobby" | "round" | "ended";

export type PlayerRecord = {
  name: string;
  connected: boolean;
  joinedAt: number;
};

export type Room = {
  hostUid: string;
  status: RoomStatus;
  phase: RoomPhase;
  round: number;
  prompt: string;
  createdAt: number;
  players?: Record<string, PlayerRecord>;
};

export type ConnectedPlayer = {
  uid: string;
  name: string;
  joinedAt: number;
};
