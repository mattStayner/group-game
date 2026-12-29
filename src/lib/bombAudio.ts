/** CountDownBoom.flac Copyright 2013 Iwan Gabovitch, CC-BY 3.0 */
export const COUNTDOWN_BOOM_SRC = "/countdown_boom.wav";
export const COUNTDOWN_LEAD_MS = 15_000;

let context: AudioContext | null = null;
let tickTimer: number | null = null;
let ticking = false;
let boomBuffer: AudioBuffer | null = null;
let boomLoad: Promise<AudioBuffer> | null = null;
let boomSource: AudioBufferSourceNode | null = null;
let boomPlaying = false;
let boomStarting = false;
let boomRequest = 0;

function audio(): AudioContext {
  if (!context) context = new AudioContext();
  return context;
}

export async function unlockBombAudio(): Promise<void> {
  const ctx = audio();
  if (ctx.state === "suspended") await ctx.resume();
}

export async function loadCountdownBoom(): Promise<void> {
  if (boomBuffer) return;
  if (!boomLoad) {
    boomLoad = (async () => {
      const ctx = audio();
      const response = await fetch(COUNTDOWN_BOOM_SRC);
      boomBuffer = await ctx.decodeAudioData(await response.arrayBuffer());
      return boomBuffer;
    })().catch((err: unknown) => {
      boomLoad = null;
      throw err;
    });
  }
  await boomLoad;
}

function stopBoomSource(): void {
  if (!boomSource) return;
  boomSource.onended = null;
  try {
    boomSource.stop();
  } catch {
    // Already stopped.
  }
  boomSource.disconnect();
  boomSource = null;
  boomPlaying = false;
}

export async function playCountdownBoom(offsetSeconds: number): Promise<void> {
  if (boomPlaying || boomStarting) return;
  boomStarting = true;
  const request = boomRequest;
  try {
    await unlockBombAudio();
    await loadCountdownBoom();
    if (request !== boomRequest || boomPlaying || !boomBuffer) return;
    const ctx = audio();
    const offset = Math.min(Math.max(0, offsetSeconds), Math.max(0, boomBuffer.duration - 0.05));
    const source = ctx.createBufferSource();
    source.buffer = boomBuffer;
    source.connect(ctx.destination);
    source.onended = () => {
      if (boomSource === source) {
        boomSource = null;
        boomPlaying = false;
      }
    };
    boomSource = source;
    boomPlaying = true;
    source.start(0, offset);
  } finally {
    boomStarting = false;
  }
}

export function pauseCountdownBoom(): void {
  boomRequest += 1;
  stopBoomSource();
}

export function stopCountdownBoom(): void {
  boomRequest += 1;
  stopBoomSource();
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
