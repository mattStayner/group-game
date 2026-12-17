import { useEffect, useState } from "react";
import type { Room } from "../types";
import { subscribeRoom } from "./rooms";

export function useRoom(code: string | null) {
  const [room, setRoom] = useState<Room | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [ready, setReady] = useState(false);

  useEffect(() => {
    if (!code) return undefined;
    setReady(false);
    return subscribeRoom(
      code,
      (next) => {
        setRoom(next);
        setReady(true);
      },
      (message) => {
        setError(message);
        setReady(true);
      },
    );
  }, [code]);

  return { room, error, ready };
}
