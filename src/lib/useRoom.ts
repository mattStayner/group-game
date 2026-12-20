import { useEffect, useState } from "react";
import type { AgentSecret, Room, StationSecrets } from "../types";
import { ensureUser, subscribeAgentSecret, subscribeRoom, subscribeStationSecrets } from "./rooms";

export function useRoom(code: string | null) {
  const [room, setRoom] = useState<Room | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [ready, setReady] = useState(false);

  useEffect(() => {
    if (!code) return undefined;
    let active = true;
    let unsubscribe: (() => void) | undefined;
    setReady(false);
    setError(null);
    ensureUser()
      .then(() => {
        if (!active) return;
        unsubscribe = subscribeRoom(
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
      })
      .catch((err: unknown) => {
        if (!active) return;
        setError(err instanceof Error ? err.message : "Could not sign in.");
        setReady(true);
      });
    return () => {
      active = false;
      unsubscribe?.();
    };
  }, [code]);

  return { room, error, ready };
}

export function useAgentSecret(code: string | null, uid: string | null) {
  const [secret, setSecret] = useState<AgentSecret | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!code || !uid) return undefined;
    let active = true;
    let unsubscribe: (() => void) | undefined;
    ensureUser()
      .then(() => {
        if (!active) return;
        unsubscribe = subscribeAgentSecret(code, uid, setSecret, setError);
      })
      .catch((err: unknown) => {
        if (!active) return;
        setError(err instanceof Error ? err.message : "Could not sign in.");
      });
    return () => {
      active = false;
      unsubscribe?.();
    };
  }, [code, uid]);

  return { secret, error };
}

export function useStationSecrets(code: string | null, enabled: boolean) {
  const [stations, setStations] = useState<StationSecrets | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!code || !enabled) return undefined;
    let active = true;
    let unsubscribe: (() => void) | undefined;
    ensureUser()
      .then(() => {
        if (!active) return;
        unsubscribe = subscribeStationSecrets(code, setStations, setError);
      })
      .catch((err: unknown) => {
        if (!active) return;
        setError(err instanceof Error ? err.message : "Could not sign in.");
      });
    return () => {
      active = false;
      unsubscribe?.();
    };
  }, [code, enabled]);

  return { stations, error };
}
