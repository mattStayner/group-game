import { useLayoutEffect, useRef, type CSSProperties } from "react";
import { Matryoshka, type DollTone } from "./Matryoshka";

/** Sizes are a percentage of the nest width. Every doll is small enough to fit inside the one before it. */
const SIZES: { tone: DollTone; size: number }[] = [
  { tone: "crimson", size: 34 },
  { tone: "ink", size: 26 },
  { tone: "malachite", size: 19.5 },
  { tone: "gold", size: 14.5 },
  { tone: "cobalt", size: 10.5 },
];

/** The painted body sits inside the 200-wide drawing, so slot edges are not the visible edges. */
const BODY_INSET = 16 / 200;
/** Equal gap between painted bodies, in nest-width percent. */
const ROW_GAP = 3.2;

const DOLLS = (() => {
  let visRight = 0;
  let prevSlotRight = 0;
  return SIZES.map((doll, index) => {
    const visLeft = index === 0 ? doll.size * BODY_INSET : visRight + ROW_GAP;
    const slotLeft = visLeft - doll.size * BODY_INSET;
    visRight = visLeft + doll.size * (1 - 2 * BODY_INSET);
    const margin = index === 0 ? 0 : slotLeft - prevSlotRight;
    prevSlotRight = slotLeft + doll.size;
    // `unit` is one unit of the doll's 200 x 276 drawing, in nest-width percent.
    return { ...doll, margin, center: slotLeft + doll.size / 2, unit: doll.size / 200 };
  });
})();

/** Distances in drawing units of the doll being opened. */
const SEAT = 8; // floor thickness the inner doll stands on
const CLEAR = 138; // lift that puts the inner doll's base above the rim
const LID_LIFT = 236; // lift that keeps the lid above the inner doll's head

/** One doll opening, in ms from the start of its step. */
const LID_OPEN = [0, 700] as const;
const TRAVEL = [600, 1800] as const;
const LID_CLOSE = [1450, 2050] as const;
const STEP = 1850;

const UNPACK = STEP * (DOLLS.length - 2) + LID_CLOSE[1];
const HOLD_CLOSED = 700;
const HOLD_ROW = 2400;
const CYCLE = HOLD_CLOSED + UNPACK + HOLD_ROW + UNPACK;

type Pose = { x: number; lift: number; tilt: number; lid: number };

function progress(value: number, from: number, to: number) {
  return Math.min(1, Math.max(0, (value - from) / (to - from)));
}

function ease(t: number) {
  return t < 0.5 ? 4 * t ** 3 : 1 - (2 - 2 * t) ** 3 / 2;
}

function lerp(from: number, to: number, t: number) {
  return from + (to - from) * t;
}

/** Poses at a point in the unpacking. Packing plays the same timeline backwards. */
function posesAt(time: number): Pose[] {
  const poses: Pose[] = [];
  DOLLS.forEach((doll, index) => {
    const opening = time - index * STEP;
    const hasInner = index < DOLLS.length - 1;
    const lid = hasInner ? ease(progress(opening, ...LID_OPEN)) * (1 - ease(progress(opening, ...LID_CLOSE))) : 0;

    if (index === 0) {
      poses.push({ x: doll.center, lift: 0, tilt: 0, lid });
      return;
    }

    const outer = DOLLS[index - 1];
    const outerPose = poses[index - 1];
    const seat = outerPose.lift + SEAT * outer.unit;
    const travel = progress(time - (index - 1) * STEP, ...TRAVEL);
    if (travel === 0) {
      poses.push({ x: outerPose.x, lift: seat, tilt: outerPose.tilt, lid });
      return;
    }

    // Straight up until the base clears the rim, across, then down once past the outer doll's side.
    const rise = ease(progress(travel, 0, 0.45));
    const across = ease(progress(travel, 0.38, 0.8));
    const settle = ease(progress(travel, 0.66, 1));
    poses.push({
      x: lerp(outer.center, doll.center, across),
      lift: lerp(seat, CLEAR * outer.unit, rise) * (1 - settle),
      tilt: 4 * Math.sin(Math.PI * across),
      lid,
    });
  });
  return poses;
}

function poseCycle(elapsed: number): Pose[] {
  const time = elapsed % CYCLE;
  const rowStart = HOLD_CLOSED + UNPACK;
  if (time < rowStart) return posesAt(Math.max(0, time - HOLD_CLOSED));
  if (time >= rowStart + HOLD_ROW) return posesAt(CYCLE - time);

  // Sway fades in and out so the row starts and ends the hold standing straight.
  const hold = (time - rowStart) / HOLD_ROW;
  return posesAt(UNPACK).map((pose, index) => ({
    ...pose,
    tilt: 2.2 * Math.sin(Math.PI * hold) * Math.sin(2 * Math.PI * hold + index * 0.6),
  }));
}

/**
 * Dolls lift out of each other one by one, stand in a row, then pack away in reverse.
 * With `dancing` they stay in a row and dance; `still` holds that row in place until the music plays.
 */
export function DollNest({
  dancing = false,
  still = false,
  className = "",
}: {
  dancing?: boolean;
  still?: boolean;
  className?: string;
}) {
  const nestRef = useRef<HTMLDivElement>(null);

  useLayoutEffect(() => {
    const nest = nestRef.current;
    if (!nest || dancing) return undefined;
    const parts = [...nest.querySelectorAll<HTMLElement>(".doll-slot")].map((slot) => ({
      rim: slot.querySelector<SVGElement>(".doll-rim")!,
      doll: slot.querySelector<SVGElement>(".doll")!,
      lid: slot.querySelector<SVGElement>(".doll-lid")!,
    }));

    const draw = (elapsed: number) => {
      poseCycle(elapsed).forEach((pose, index) => {
        const { center, size, unit } = DOLLS[index];
        const { rim, doll, lid } = parts[index];
        const x = ((pose.x - center) / size) * 100;
        const y = (-pose.lift / (unit * 276)) * 100;
        const place = `translate(${x}%, ${y}%) rotate(${pose.tilt}deg)`;
        doll.style.transform = place;
        rim.style.transform = place;
        rim.style.visibility = pose.lid > 0 ? "visible" : "";
        lid.style.transform = `translateY(${-LID_LIFT * pose.lid}px) rotate(${-7 * pose.lid}deg)`;
      });
    };
    const reset = () => {
      for (const { rim, doll, lid } of parts) {
        for (const part of [rim, doll, lid]) part.style.transform = "";
        rim.style.visibility = "";
      }
    };

    const motion = window.matchMedia("(prefers-reduced-motion: reduce)");
    let frame = 0;
    const start = () => {
      window.cancelAnimationFrame(frame);
      if (motion.matches) {
        reset();
        return;
      }
      const started = performance.now();
      const tick = (now: number) => {
        draw(Math.max(0, now - started));
        frame = window.requestAnimationFrame(tick);
      };
      draw(0);
      frame = window.requestAnimationFrame(tick);
    };

    start();
    motion.addEventListener("change", start);
    return () => {
      window.cancelAnimationFrame(frame);
      motion.removeEventListener("change", start);
      reset();
    };
  }, [dancing]);

  return (
    <div ref={nestRef} className={`doll-nest ${dancing ? "dancing" : ""} ${still ? "still" : ""} ${className}`} aria-hidden="true">
      {DOLLS.map((doll, index) => (
        <span
          key={index}
          className="doll-slot"
          style={{ "--size": `${doll.size}%`, "--i": index, marginLeft: `${doll.margin}%` } as CSSProperties}
        >
          <svg className="doll-rim" viewBox="0 14 200 276" focusable="false">
            <ellipse cx="100" cy="166" rx="74" ry="9" fill="#0b0d0f" stroke="#e0b35a" strokeWidth="1.5" />
          </svg>
          <Matryoshka tone={doll.tone} shell />
        </span>
      ))}
    </div>
  );
}
