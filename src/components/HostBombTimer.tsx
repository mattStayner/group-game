import { useEffect, useRef, useState } from "react";
import { timerInPlay, timerRemainingMs } from "../lib/game";
import {
  COUNTDOWN_LEAD_MS,
  loadCountdownBoom,
  pauseCountdownBoom,
  playCountdownBoom,
  startBombTicks,
  stopBombTicks,
  stopCountdownBoom,
  unlockBombAudio,
} from "../lib/bombAudio";
import { endGameTimer, pauseGameTimer, resetGameTimer, startGameTimer } from "../lib/rooms";
import type { RoomTimer } from "../types";
import { SpyClock } from "./SpyClock";

export function HostBombTimer({
  code,
  timer,
  durationSeconds,
  silent = false,
}: {
  code: string;
  timer: RoomTimer | null | undefined;
  durationSeconds: number;
  silent?: boolean;
}) {
  const [now, setNow] = useState(() => Date.now());
  const timerRef = useRef(timer);
  timerRef.current = timer;
  const durationMs = timer?.durationMs || durationSeconds * 1000;
  const remaining = timer ? timerRemainingMs(timer, now) : durationMs;
  const running = Boolean(timer?.running) && remaining > 0;
  const ended = remaining <= 0 && Boolean(timer?.ended || timer?.running || (timer && timer.remainingMs <= 0));
  const live = timerInPlay(timer);
  const ticking = running && remaining > COUNTDOWN_LEAD_MS;

  useEffect(() => {
    const id = window.setInterval(() => setNow(Date.now()), 100);
    return () => window.clearInterval(id);
  }, []);

  useEffect(() => {
    void loadCountdownBoom().catch(() => undefined);
  }, []);

  useEffect(() => {
    if (silent || !ticking) {
      stopBombTicks();
      return undefined;
    }
    startBombTicks(() => timerRemainingMs(timer, Date.now()));
    return () => stopBombTicks();
  }, [ticking, silent, timer]);

  useEffect(() => {
    if (!timer) {
      stopCountdownBoom();
      return undefined;
    }
    if (remaining <= 0) return undefined;
    if (!live) {
      stopCountdownBoom();
      return undefined;
    }
    if (!running) {
      pauseCountdownBoom();
      return undefined;
    }
    if (remaining <= COUNTDOWN_LEAD_MS) {
      void playCountdownBoom((COUNTDOWN_LEAD_MS - remaining) / 1000).catch(() => undefined);
      return undefined;
    }
    stopCountdownBoom();
    return undefined;
  }, [live, remaining, running, timer]);

  useEffect(() => {
    if (!running || remaining > COUNTDOWN_LEAD_MS) return undefined;
    const unlock = () => {
      const current = timerRef.current;
      const left = current ? timerRemainingMs(current, Date.now()) : 0;
      void unlockBombAudio().then(() => {
        if (left > 0 && left <= COUNTDOWN_LEAD_MS) {
          void playCountdownBoom((COUNTDOWN_LEAD_MS - left) / 1000).catch(() => undefined);
        }
      });
    };
    window.addEventListener("pointerdown", unlock);
    window.addEventListener("keydown", unlock);
    return () => {
      window.removeEventListener("pointerdown", unlock);
      window.removeEventListener("keydown", unlock);
    };
  }, [remaining > COUNTDOWN_LEAD_MS, running]);

  useEffect(() => {
    if (remaining > 0) return;
    if (!timer) return;
    if (timer.running || (!timer.ended && timer.remainingMs <= 0)) {
      void endGameTimer(code).catch(() => undefined);
    }
  }, [code, remaining, timer]);

  async function start() {
    await unlockBombAudio();
    await loadCountdownBoom().catch(() => undefined);
    await startGameTimer(code);
  }

  return (
    <div className={`bomb-timer${live ? " live" : ""}`} data-testid={silent ? "round-timer" : "bomb-timer"}>
      <SpyClock remainingMs={remaining} durationMs={durationMs} running={running} ended={ended} />
      <div className="row">
        {running ? (
          <button type="button" className="secondary" data-testid="timer-pause" onClick={() => void pauseGameTimer(code)}>
            Pause
          </button>
        ) : ended ? null : (
          <button type="button" data-testid="timer-start" onClick={() => void start()}>
            {live ? "Resume" : "Start clock"}
          </button>
        )}
        {live ? (
          <button
            type="button"
            className="secondary"
            data-testid="timer-finish"
            onClick={() => {
              stopCountdownBoom();
              void endGameTimer(code, true);
            }}
          >
            Finish early
          </button>
        ) : null}
        {live || ended ? (
          <button
            type="button"
            className="secondary"
            data-testid="timer-reset"
            onClick={() => {
              stopCountdownBoom();
              void resetGameTimer(code);
            }}
          >
            Reset
          </button>
        ) : null}
      </div>
    </div>
  );
}
