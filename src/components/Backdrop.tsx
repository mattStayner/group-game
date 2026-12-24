import type { CSSProperties } from "react";

const TOWERS = [
  { x: 90, top: 218, width: 46 },
  { x: 170, top: 168, width: 60 },
  { x: 262, top: 120, width: 72 },
  { x: 356, top: 176, width: 56 },
  { x: 432, top: 226, width: 42 },
  { x: 1010, top: 224, width: 44 },
  { x: 1092, top: 164, width: 62 },
  { x: 1188, top: 108, width: 76 },
  { x: 1284, top: 172, width: 58 },
  { x: 1366, top: 222, width: 44 },
];

const FLAKES = Array.from({ length: 34 }, (_, index) => ({
  left: (index * 37.7) % 100,
  size: 2 + ((index * 7) % 5),
  duration: 13 + ((index * 5) % 14),
  delay: -((index * 3.3) % 27),
  drift: ((index * 29) % 90) - 45,
}));

function tower({ x, top, width }: (typeof TOWERS)[number]): string {
  const half = width / 2;
  const neck = half * 0.62;
  const height = width * 1.15;
  const base = top + height;
  return [
    `M${x - neck} ${base}`,
    `C${x - half * 1.5} ${base - height * 0.4} ${x - half * 0.5} ${base - height * 0.62} ${x} ${top}`,
    `C${x + half * 0.5} ${base - height * 0.62} ${x + half * 1.5} ${base - height * 0.4} ${x + neck} ${base}`,
    `V320H${x - neck}Z`,
    `M${x - 1.5} ${top - 20}H${x + 1.5}V${top + 6}H${x - 1.5}Z`,
  ].join("");
}

export function Backdrop() {
  return (
    <div className="backdrop" aria-hidden="true">
      <svg className="skyline" viewBox="0 0 1440 320" preserveAspectRatio="xMidYMax slice">
        <path d={TOWERS.map(tower).join("")} />
        <path d="M0 286H1440V320H0Z" />
        <path d={Array.from({ length: 48 }, (_, index) => `M${index * 30 + 4} 274h18v14h-18Z`).join("")} />
      </svg>
      {FLAKES.map((flake, index) => (
        <span
          key={index}
          className="flake"
          style={
            {
              left: `${flake.left}%`,
              width: flake.size,
              height: flake.size,
              animationDuration: `${flake.duration}s`,
              animationDelay: `${flake.delay}s`,
              "--drift": `${flake.drift}px`,
            } as CSSProperties
          }
        />
      ))}
    </div>
  );
}
