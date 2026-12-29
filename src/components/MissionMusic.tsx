import { useEffect, useRef, useState } from "react";

export function MissionMusic({ playing, srcs }: { playing: boolean; srcs: readonly string[] }) {
  const audioRef = useRef<HTMLAudioElement>(null);
  const [blocked, setBlocked] = useState(false);
  const [index, setIndex] = useState(0);
  const playlistKey = srcs.join("|");
  const playlist = srcs.length > 1;
  const src = srcs[index] ?? srcs[0] ?? "";

  useEffect(() => {
    setIndex(0);
  }, [playlistKey]);

  useEffect(() => {
    const audio = audioRef.current;
    if (!audio || !src) return undefined;
    audio.loop = !playlist;
    if (audio.getAttribute("src") !== src) {
      audio.src = src;
    }
    if (!playing) {
      audio.pause();
      setBlocked(false);
      return undefined;
    }

    audio.currentTime = 0;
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

    const onEnded = () => {
      if (!playing || cancelled) return;
      if (playlist) {
        setIndex((current) => (current + 1) % srcs.length);
        return;
      }
      audio.currentTime = 0;
      start();
    };
    audio.addEventListener("ended", onEnded);

    start();
    return () => {
      cancelled = true;
      audio.removeEventListener("ended", onEnded);
    };
  }, [playing, src, playlist, srcs.length]);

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

  if (!src) return null;

  return (
    <>
      <audio
        ref={audioRef}
        src={src}
        loop={!playlist}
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
