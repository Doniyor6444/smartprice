import { useId } from 'react';

/** Static robot head (same drawing as RobotIntro) — the brand icon used by <Logo>. */
export function RobotHead({ size = 32, className }: { size?: number; className?: string }) {
  const id = useId().replace(/:/g, '');
  const shell = `rh-shell-${id}`;
  const visor = `rh-visor-${id}`;
  const ear = `rh-ear-${id}`;
  return (
    <svg viewBox="80 26 240 212" width={size} height={size} className={className} aria-hidden>
      <defs>
        <linearGradient id={shell} x1="0" y1="0" x2="1" y2="1">
          <stop offset="0" stopColor="#ffffff" />
          <stop offset="1" stopColor="#dbe8f0" />
        </linearGradient>
        <linearGradient id={visor} x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" stopColor="#16364a" />
          <stop offset="1" stopColor="#0a1c29" />
        </linearGradient>
        <linearGradient id={ear} x1="0" y1="0" x2="1" y2="0">
          <stop offset="0" stopColor="#7ff7d6" />
          <stop offset="1" stopColor="#1fae95" />
        </linearGradient>
      </defs>
      <g stroke="#1d8a80" strokeWidth="5" strokeLinejoin="round">
        <path d="M190 88 C186 68 172 58 158 52" fill="none" strokeWidth="8" strokeLinecap="round" />
        <circle cx="152" cy="46" r="15" fill={`url(#${shell})`} />
        <circle cx="152" cy="46" r="8" fill="#4ff0c4" stroke="none" />
        <rect x="84" y="132" width="24" height="60" rx="12" fill={`url(#${ear})`} />
        <rect x="292" y="132" width="24" height="60" rx="12" fill={`url(#${ear})`} />
        <path d="M200 84 C262 84 304 104 306 160 C308 212 270 230 200 230 C130 230 92 212 94 160 C96 104 138 84 200 84 Z" fill={`url(#${shell})`} />
        <rect x="122" y="112" width="156" height="92" rx="44" fill={`url(#${visor})`} stroke="#3fd8b2" strokeWidth="4" />
        <g fill="none" stroke="#4ff0c4" strokeWidth="9" strokeLinecap="round">
          <path d="M146 162 Q160 140 174 162" />
          <path d="M226 162 Q240 140 254 162" />
          <path d="M189 176 Q200 188 211 176" />
        </g>
      </g>
    </svg>
  );
}
