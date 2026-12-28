import { formatTimer } from "../lib/game";

const RING = 164;
const TICKS = Array.from({ length: 60 }, (_, index) => index);

function starPoints(radius: number): string {
  return Array.from({ length: 10 }, (_, index) => {
    const reach = index % 2 === 0 ? radius : radius * 0.4;
    const angle = (index * Math.PI) / 5;
    return `${(Math.sin(angle) * reach).toFixed(2)},${(-Math.cos(angle) * reach).toFixed(2)}`;
  }).join(" ");
}

const STAR = starPoints(19);

export function SpyClock({
  remainingMs,
  durationMs,
  running,
  ended,
}: {
  remainingMs: number;
  durationMs: number;
  running: boolean;
  ended: boolean;
}) {
  const left = ended || durationMs <= 0 ? 0 : Math.min(1, remainingMs / durationMs);
  const seconds = Math.ceil(remainingMs / 1000);
  const urgent = running && seconds <= 10;
  const time = ended ? "TIME!" : urgent ? String(seconds) : formatTimer(remainingMs);
  const glance = !running ? 0 : seconds % 2 === 0 ? -5 : 5;
  const state = ended ? " ended" : urgent ? " urgent" : running ? " running" : "";

  return (
    <svg className={`spy-clock${state}`} viewBox="0 0 400 400" role="img" aria-label={ended ? "Time is up" : `${formatTimer(remainingMs)} left`}>
      <defs>
        <radialGradient id="spy-dial" cx="50%" cy="38%" r="65%">
          <stop offset="0" stopColor="#4a1a1e" />
          <stop offset="1" stopColor="#111417" />
        </radialGradient>
        <linearGradient id="spy-gold" x1="0" y1="0" x2="1" y2="1">
          <stop offset="0" stopColor="#f6dc9c" />
          <stop offset="0.5" stopColor="#b27f2c" />
          <stop offset="1" stopColor="#f0cd86" />
        </linearGradient>
      </defs>

      <circle cx="200" cy="200" r="196" fill="url(#spy-gold)" />
      <circle cx="200" cy="200" r="188" fill="#15181b" />
      {TICKS.map((tick) => (
        <line
          key={tick}
          x1="200"
          x2="200"
          y1="14"
          y2={tick % 5 === 0 ? 26 : 20}
          stroke="#e0b35a"
          strokeWidth={tick % 5 === 0 ? 4 : 1.5}
          transform={`rotate(${tick * 6} 200 200)`}
        />
      ))}

      <circle cx="200" cy="200" r={RING} fill="none" stroke="#2d3439" strokeWidth="18" />
      {left > 0 ? (
        <circle
          className="spy-ring"
          cx="200"
          cy="200"
          r={RING}
          fill="none"
          strokeWidth="18"
          pathLength={1}
          strokeDasharray={`${left} ${1 - left}`}
          strokeDashoffset={left - 1}
          transform="rotate(-90 200 200)"
        />
      ) : null}

      <circle cx="200" cy="200" r="150" fill="url(#spy-dial)" stroke="url(#spy-gold)" strokeWidth="3" />
      <g className="spy-sweep">
        <path d="M200 200 L200 53 A147 147 0 0 0 96 96 Z" fill="#e64c4c" opacity="0.16" />
        <line x1="200" y1="200" x2="200" y2="53" stroke="#e64c4c" strokeWidth="2" opacity="0.6" />
      </g>

      <g className="spy-face">
        <path d="M164 120 h72 v26 q0 34 -36 38 q-36 -4 -36 -38 Z" fill="#f0c9a4" />
        <g fill="#fff">
          <ellipse cx="184" cy="138" rx="12" ry={urgent ? 12 : 8} />
          <ellipse cx="216" cy="138" rx="12" ry={urgent ? 12 : 8} />
        </g>
        <g className="spy-eyes" style={{ transform: `translateX(${glance}px)` }} fill="#111417">
          <circle cx="184" cy="138" r="5" />
          <circle cx="216" cy="138" r="5" />
        </g>
        <path d="M200 156 q-12 -8 -26 5 q14 5 26 -1 q12 6 26 1 q-14 -13 -26 -5 Z" fill="#2a1a14" />
        <path d="M134 192 L156 146 L200 182 L244 146 L266 192 Z" fill="#7d5a34" />
        <path d="M156 146 L200 182 L184 192 L150 160 Z M244 146 L200 182 L216 192 L250 160 Z" fill="#a67a48" />
      </g>
      <g className="spy-hat">
        <path d="M160 118 L167 80 Q172 68 188 74 Q200 80 212 74 Q228 68 233 80 L240 118 Z" fill="#2d3439" />
        <path d="M162 107 h76 l2 13 h-80 Z" fill="#b92f33" />
        <ellipse cx="200" cy="122" rx="66" ry="9" fill="#2d3439" />
      </g>

      <text
        className="spy-time"
        data-testid="bomb-clock"
        x="200"
        y="278"
        textAnchor="middle"
        fontSize={ended ? 84 : urgent ? 124 : time.length > 4 ? 102 : 118}
      >
        {time}
      </text>
      <text className="spy-secret" x="200" y="312" textAnchor="middle" lang="ru">
        {ended ? "ВРЕМЯ ВЫШЛО" : "СЕКРЕТНО"}
      </text>

      <g transform={`rotate(${(1 - left) * 360} 200 200) translate(200 ${200 - RING})`}>
        <polygon className="spy-star" points={STAR} />
      </g>
    </svg>
  );
}
