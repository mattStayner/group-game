import { useEffect, useRef, useState } from "react";
import { timerInPlay, timerRemainingMs } from "../lib/game";
import { playAirHorn, startBombTicks, stopBombTicks, unlockBombAudio } from "../lib/bombAudio";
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
  const horned = useRef(false);
  const sawRunning = useRef(false);
  const durationMs = timer?.durationMs || durationSeconds * 1000;
  const remaining = timer ? timerRemainingMs(timer, now) : durationMs;
  const running = Boolean(timer?.running) && remaining > 0;
  const ended = remaining <= 0 && Boolean(timer?.ended || timer?.running || (timer && timer.remainingMs <= 0));
  const live = timerInPlay(timer);

  useEffect(() => {
    const id = window.setInterval(() => setNow(Date.now()), 100);
    return () => window.clearInterval(id);
  }, []);

  useEffect(() => {
    if (silent || !running) {
      stopBombTicks();
      return undefined;
    }
    startBombTicks(() => timerRemainingMs(timer, Date.now()));
    return () => stopBombTicks();
  }, [running, silent, timer]);

  useEffect(() => {
    if (timer?.running) sawRunning.current = true;
    if (remaining > 0) {
      horned.current = false;
      return;
    }
    if (!timer) return;
    if (!silent && !horned.current && sawRunning.current) {
      horned.current = true;
      playAirHorn();
    }
    if (timer.running || (!timer.ended && timer.remainingMs <= 0)) {
      void endGameTimer(code).catch(() => undefined);
    }
  }, [code, remaining, silent, timer]);

  async function start() {
    if (!silent) await unlockBombAudio();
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
          <button type="button" className="secondary" data-testid="timer-finish" onClick={() => void endGameTimer(code, true)}>
            Finish early
          </button>
        ) : null}
        {live || ended ? (
          <button type="button" className="secondary" data-testid="timer-reset" onClick={() => void resetGameTimer(code)}>
            Reset
          </button>
        ) : null}
      </div>
    </div>
  );
}
