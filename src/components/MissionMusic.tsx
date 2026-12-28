import { useEffect, useRef, useState } from "react";

export function MissionMusic({ playing }: { playing: boolean }) {
  const audioRef = useRef<HTMLAudioElement>(null);
  const [blocked, setBlocked] = useState(false);

  useEffect(() => {
    const audio = audioRef.current;
    if (!audio) return undefined;
    audio.loop = true;
    if (!playing) {
      audio.pause();
      setBlocked(false);
      return undefined;
    }

    let cancelled = false;
    const start = () => {
      void audio.play().then(() => {
        if (!cancelled) setBlocked(false);
      }).catch((err: unknown) => {
        if (cancelled) return;
        if (err instanceof DOMException && err.name === "AbortError") return;
        setBlocked(true);
      });
    };

    start();
    return () => {
      cancelled = true;
    };
  }, [playing]);

  useEffect(() => {
    if (!playing || !blocked) return undefined;
    const unlock = () => {
      const audio = audioRef.current;
      if (!audio) return;
      void audio.play().then(() => setBlocked(false)).catch(() => undefined);
    };
    window.addEventListener("pointerdown", unlock);
    window.addEventListener("keydown", unlock);
    return () => {
      window.removeEventListener("pointerdown", unlock);
      window.removeEventListener("keydown", unlock);
    };
  }, [playing, blocked]);

  useEffect(() => {
    const audio = audioRef.current;
    return () => {
      audio?.pause();
    };
  }, []);

  return (
    <>
      <audio
        ref={audioRef}
        src="/mission_impossible.m4a"
        loop
        preload="auto"
        data-testid="mission-audio"
      />
      {playing && blocked ? (
        <button
          type="button"
          className="mission-music"
          data-testid="mission-music"
          onClick={() => {
            const audio = audioRef.current;
            if (!audio) return;
            void audio.play().then(() => setBlocked(false)).catch(() => undefined);
          }}
        >
          Play theme
        </button>
      ) : null}
    </>
  );
}
