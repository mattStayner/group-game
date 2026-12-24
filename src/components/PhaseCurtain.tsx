import { useLayoutEffect, useRef, useState } from "react";
import type { RoomPhase } from "../types";
import { Matryoshka } from "./Matryoshka";

const CURTAIN_MS = 2400;

/** Closes velvet curtains over the TV whenever the phase changes. Stays quiet on first load. */
export function PhaseCurtain({ phase, label }: { phase?: RoomPhase; label: string }) {
  const previous = useRef<RoomPhase | undefined>(undefined);
  const [visible, setVisible] = useState(false);

  useLayoutEffect(() => {
    const before = previous.current;
    previous.current = phase;
    if (!before || !phase || before === phase) return undefined;
    setVisible(true);
    const timer = window.setTimeout(() => setVisible(false), CURTAIN_MS);
    return () => window.clearTimeout(timer);
  }, [phase]);

  if (!visible) return null;
  return (
    <div key={phase} className="curtain" aria-hidden="true">
      <span className="curtain-half left" />
      <span className="curtain-half right" />
      <div className="curtain-title">
        <Matryoshka tone="gold" />
        <p>{label}</p>
      </div>
    </div>
  );
}
