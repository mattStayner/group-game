import { useEffect, useRef, useState } from "react";
import { formatTimer, timerRemainingMs } from "../lib/game";
import { playAirHorn, startBombTicks, stopBombTicks, unlockBombAudio } from "../lib/bombAudio";
import { endGameTimer, pauseGameTimer, resetGameTimer, startGameTimer } from "../lib/rooms";
import type { RoomTimer } from "../types";

export function HostBombTimer({
  code,
  timer,
  durationSeconds,
  silent = false,
  label = "Bomb timer",
}: {
  code: string;
  timer: RoomTimer | null | undefined;
  durationSeconds: number;
  silent?: boolean;
  label?: string;
}) {
  const [now, setNow] = useState(() => Date.now());
  const horned = useRef(false);
  const sawRunning = useRef(false);
  const remaining = timer ? timerRemainingMs(timer, now) : durationSeconds * 1000;
  const running = Boolean(timer?.running) && remaining > 0;
  const ended = remaining <= 0 && Boolean(timer?.ended || timer?.running || (timer && timer.remainingMs <= 0));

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
    <div className={`bomb-timer${ended ? " ended" : remaining <= 10_000 && running ? " urgent" : ""}`} data-testid={silent ? "round-timer" : "bomb-timer"}>
      <p className="kicker">{ended ? "Time" : label}</p>
      <p className="bomb-clock" data-testid="bomb-clock">{ended ? "0:00" : formatTimer(remaining)}</p>
      <div className="row">
        {running ? (
          <button type="button" className="secondary" data-testid="timer-pause" onClick={() => void pauseGameTimer(code)}>
            Pause
          </button>
        ) : (
          <button type="button" data-testid="timer-start" disabled={ended} onClick={() => void start()}>
            Start timer
          </button>
        )}
        <button type="button" className="secondary" data-testid="timer-reset" onClick={() => void resetGameTimer(code)}>
          Reset
        </button>
      </div>
    </div>
  );
}
