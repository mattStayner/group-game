import { useEffect, useRef, useState } from "react";

/** `onPlayingChange` must be stable, such as a state setter. */
export function DanceMusic({
  playing,
  onPlayingChange,
  resetKey = 0,
}: {
  playing: boolean;
  onPlayingChange: (playing: boolean) => void;
  resetKey?: number;
}) {
  const audioRef = useRef<HTMLAudioElement>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    const audio = audioRef.current;
    return () => {
      audio?.pause();
      onPlayingChange(false);
    };
  }, [onPlayingChange]);

  useEffect(() => {
    const audio = audioRef.current;
    if (!audio || resetKey === 0) return;
    audio.pause();
    audio.currentTime = 0;
    onPlayingChange(false);
    setError(null);
  }, [resetKey, onPlayingChange]);

  async function toggle() {
    const audio = audioRef.current;
    if (!audio) return;
    setError(null);
    if (!audio.paused) {
      audio.pause();
      return;
    }
    try {
      await audio.play();
    } catch (err) {
      if (err instanceof DOMException && err.name === "AbortError") return;
      setError("Could not play the song.");
    }
  }

  return (
    <div className="dance-music">
      <audio
        ref={audioRef}
        src="/sasha.mp3"
        preload="auto"
        data-testid="dance-audio"
        onPlay={() => onPlayingChange(true)}
        onPause={() => onPlayingChange(false)}
        onEnded={() => onPlayingChange(false)}
      />
      <button
        type="button"
        data-testid="dance-music"
        aria-pressed={playing}
        onClick={() => void toggle()}
      >
        {playing ? "Pause" : "Play"}
      </button>
      {error ? <p className="banner" role="alert">{error}</p> : null}
    </div>
  );
}
