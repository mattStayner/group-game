import { useId, type CSSProperties } from "react";

export type DollTone = "crimson" | "ink" | "gold" | "malachite";

const BODY =
  "M100 22C138 22 158 50 156 84C155 104 150 112 158 130C176 156 184 188 180 222C177 256 160 280 146 286H54C40 280 23 256 20 222C16 188 24 156 42 130C50 112 45 104 44 84C42 50 62 22 100 22Z";
const SEAM = "M0 164Q100 184 200 164";

const SCARF_DOTS = Array.from({ length: 11 }, (_, index) => {
  const angle = Math.PI * (0.92 + (index / 10) * 1.16);
  return { x: 100 + Math.cos(angle) * 47, y: 84 + Math.sin(angle) * 51 };
});

function Flower({ x, y, size }: { x: number; y: number; size: number }) {
  return (
    <g transform={`translate(${x} ${y}) scale(${size})`}>
      {[0, 72, 144, 216, 288].map((turn) => (
        <ellipse key={turn} cx="0" cy="-7" rx="5" ry="7" fill="var(--doll-flower)" transform={`rotate(${turn})`} />
      ))}
      <circle r="4" fill="#e0b35a" />
    </g>
  );
}

function DollPaint({ id }: { id: string }) {
  return (
    <g clipPath={`url(#${id}-body)`}>
      <path d={BODY} fill="var(--doll-body)" />
      <path d="M0 0H200V118C172 148 134 156 100 160C66 156 28 148 0 118Z" fill="var(--doll-scarf)" />
      <path d="M0 118C28 148 66 156 100 160C134 156 172 148 200 118" fill="none" stroke="#e0b35a" strokeWidth="2.5" />

      <ellipse cx="100" cy="84" rx="39" ry="42" fill="#e0b35a" />
      <ellipse cx="100" cy="84" rx="36" ry="39" fill="#ecdcc6" />
      <path d="M64 82C65 52 86 44 100 54C114 44 135 52 136 82C128 65 113 60 100 60C87 60 72 65 64 82Z" fill="#2a1a16" />
      <circle cx="77" cy="102" r="6.5" fill="#c93b3b" opacity="0.42" />
      <circle cx="123" cy="102" r="6.5" fill="#c93b3b" opacity="0.42" />
      <path d="M92 108Q96 104.5 100 107Q104 104.5 108 108Q100 115 92 108Z" fill="#b3262b" />
      {SCARF_DOTS.map((dot) => (
        <circle key={dot.x} cx={dot.x} cy={dot.y} r="1.9" fill="#e0b35a" />
      ))}

      <path d="M100 134C86 124 76 130 74 140C84 146 94 143 100 136C106 143 116 146 126 140C124 130 114 124 100 134Z" fill="var(--doll-flower)" stroke="#e0b35a" strokeWidth="1.5" />
      <circle cx="100" cy="136" r="5" fill="#e0b35a" />

      <ellipse cx="100" cy="225" rx="50" ry="43" fill="var(--doll-apron)" stroke="#e0b35a" strokeWidth="2.5" />
      <path d="M100 222C84 236 76 246 66 244M100 222C116 236 124 246 134 244M100 222V258" fill="none" stroke="#2f6b52" strokeWidth="2.5" strokeLinecap="round" />
      <path d="M84 237C78 228 70 228 66 232C70 239 78 241 84 237ZM116 237C122 228 130 228 134 232C130 239 122 241 116 237Z" fill="#2f6b52" />
      <Flower x={100} y={211} size={1.35} />
      <Flower x={74} y={249} size={0.7} />
      <Flower x={126} y={249} size={0.7} />
      <circle cx="100" cy="256" r="3" fill="#e0b35a" />
      <path d="M0 274Q100 284 200 274V300H0Z" fill="var(--doll-scarf)" />
      <path d="M0 274Q100 284 200 274" fill="none" stroke="#e0b35a" strokeWidth="2" />

      <path d={BODY} fill={`url(#${id}-shade)`} />
      <path d={SEAM} fill="none" stroke="#e0b35a" strokeWidth="2.5" />

      {/* Sunglasses traced from the cover of the printed spy book. */}
      <g>
        <path d="M63 76H96L91.6 92.5H67Z" fill="#111417" />
        <path d="M104 76H137L133 92.5H108.1Z" fill="#111417" />
        <path d="M93.8 78.2H106.2V82.2H93.8Z" fill="#111417" />
        <path d="M71.1 80.3L79.5 88.4M112.2 80.3L120.5 88.4" stroke="#fff" strokeWidth="3" strokeLinecap="round" />
      </g>
    </g>
  );
}

/** A nesting doll. With `photo` it opens to reveal that person; otherwise a smaller doll sits inside. */
export function Matryoshka({
  tone = "crimson",
  photo,
  className = "",
}: {
  tone?: DollTone;
  photo?: string;
  className?: string;
}) {
  const id = `doll${useId().replace(/\W/g, "")}`;
  return (
    <svg
      className={`doll doll-${tone} ${className}`}
      viewBox={photo ? "0 -100 200 392" : "0 14 200 276"}
      aria-hidden="true"
      focusable="false"
    >
      <defs>
        <clipPath id={`${id}-body`}>
          <path d={BODY} />
        </clipPath>
        <clipPath id={`${id}-top`}>
          <path d="M0 -10H200V164Q100 184 0 164Z" />
        </clipPath>
        <clipPath id={`${id}-bottom`}>
          <path d="M0 164Q100 184 200 164V300H0Z" />
        </clipPath>
        <clipPath id={`${id}-lens`}>
          <path d="M63 76H96L91.6 92.5H67ZM104 76H137L133 92.5H108.1Z" />
        </clipPath>
        <clipPath id={`${id}-photo`}>
          <circle cx="100" cy="110" r="46" />
        </clipPath>
        <linearGradient id={`${id}-shade`} x1="0" x2="1">
          <stop offset="0" stopColor="#000" stopOpacity="0.42" />
          <stop offset="0.3" stopColor="#fff" stopOpacity="0.14" />
          <stop offset="0.55" stopColor="#000" stopOpacity="0" />
          <stop offset="1" stopColor="#000" stopOpacity="0.5" />
        </linearGradient>
        <g id={`${id}-paint`}>
          <DollPaint id={id} />
        </g>
      </defs>

      <ellipse cx="100" cy="166" rx="74" ry="9" fill="#0b0d0f" stroke="#e0b35a" strokeWidth="1.5" />
      {photo ? (
        <g className="doll-photo">
          <image
            href={photo}
            x="54"
            y="64"
            width="92"
            height="92"
            preserveAspectRatio="xMidYMid slice"
            clipPath={`url(#${id}-photo)`}
          />
          <circle cx="100" cy="110" r="46" fill="none" stroke="#e0b35a" strokeWidth="3" />
        </g>
      ) : (
        <use href={`#${id}-paint`} transform="translate(100 164) scale(0.6) translate(-100 -110)" />
      )}
      <use href={`#${id}-paint`} clipPath={`url(#${id}-bottom)`} />
      <g className="doll-lid">
        <use href={`#${id}-paint`} clipPath={`url(#${id}-top)`} />
        <g clipPath={`url(#${id}-lens)`}>
          <path className="doll-glint" d="M40 98L52 70H62L50 98Z" fill="#fff" opacity="0.75" />
        </g>
      </g>
    </svg>
  );
}

const NEST: { tone: DollTone; size: number }[] = [
  { tone: "crimson", size: 34 },
  { tone: "ink", size: 26 },
  { tone: "malachite", size: 19.5 },
  { tone: "gold", size: 14.5 },
  { tone: "crimson", size: 10.5 },
];

/** The set unpacks out of the largest doll, then stands in a row. */
export function DollNest({ dancing = false, className = "" }: { dancing?: boolean; className?: string }) {
  let edge = 0;
  const dolls = NEST.map((doll, index) => {
    const center = edge + doll.size / 2;
    edge += doll.size;
    return { ...doll, index, from: ((NEST[0].size / 2 - center) / doll.size) * 100 };
  });
  return (
    <div className={`doll-nest ${dancing ? "dancing" : ""} ${className}`} aria-hidden="true">
      {dolls.map((doll) => (
        <span
          key={doll.index}
          className="doll-slot"
          style={{ "--size": `${doll.size}%`, "--from": `${doll.from}%`, "--i": doll.index } as CSSProperties}
        >
          <Matryoshka tone={doll.tone} />
        </span>
      ))}
    </div>
  );
}
