let context: AudioContext | null = null;
let tickTimer: number | null = null;
let ticking = false;

function audio(): AudioContext {
  if (!context) context = new AudioContext();
  return context;
}

export async function unlockBombAudio(): Promise<void> {
  const ctx = audio();
  if (ctx.state === "suspended") await ctx.resume();
}

function beep(frequency: number, duration: number, type: OscillatorType, gainValue: number) {
  const ctx = audio();
  const oscillator = ctx.createOscillator();
  const gain = ctx.createGain();
  oscillator.type = type;
  oscillator.frequency.value = frequency;
  gain.gain.setValueAtTime(gainValue, ctx.currentTime);
  gain.gain.exponentialRampToValueAtTime(0.001, ctx.currentTime + duration);
  oscillator.connect(gain);
  gain.connect(ctx.destination);
  oscillator.start();
  oscillator.stop(ctx.currentTime + duration);
}

function tickInterval(remainingMs: number): number {
  if (remainingMs > 60_000) return 1000;
  if (remainingMs > 30_000) return 700;
  if (remainingMs > 10_000) return 400;
  return 220;
}

export function startBombTicks(getRemainingMs: () => number): void {
  stopBombTicks();
  ticking = true;
  const loop = () => {
    if (!ticking) return;
    const remaining = getRemainingMs();
    if (remaining <= 0) {
      stopBombTicks();
      return;
    }
    beep(remaining > 10_000 ? 880 : 1180, 0.07, "square", 0.08);
    tickTimer = window.setTimeout(loop, tickInterval(remaining));
  };
  loop();
}

export function stopBombTicks(): void {
  ticking = false;
  if (tickTimer !== null) {
    window.clearTimeout(tickTimer);
    tickTimer = null;
  }
}

export function playAirHorn(): void {
  const ctx = audio();
  const now = ctx.currentTime;
  const freqs = [370, 466, 554];
  for (const frequency of freqs) {
    const oscillator = ctx.createOscillator();
    const gain = ctx.createGain();
    oscillator.type = "sawtooth";
    oscillator.frequency.setValueAtTime(frequency, now);
    oscillator.frequency.linearRampToValueAtTime(frequency * 0.92, now + 1.15);
    gain.gain.setValueAtTime(0.0001, now);
    gain.gain.exponentialRampToValueAtTime(0.18, now + 0.04);
    gain.gain.setValueAtTime(0.18, now + 0.85);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 1.2);
    oscillator.connect(gain);
    gain.connect(ctx.destination);
    oscillator.start(now);
    oscillator.stop(now + 1.25);
  }
}
