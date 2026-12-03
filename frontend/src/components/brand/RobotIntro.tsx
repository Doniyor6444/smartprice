import { cn } from '@/utils/cn';
import './robot-intro.css';

/**
 * Animated SmartPrice AI robot for the empty chat screen.
 * Plays once on mount: head → body (torso, arms, legs), then idles
 * (float, blink, looks left and right, tilts its head and waves).
 * Transparent background; colours follow the light/dark theme (see robot-intro.css).
 * `leaving` plays the exit while the chat is being created.
 */
export function RobotIntro({ size = 240, leaving = false, className }: { size?: number; leaving?: boolean; className?: string }) {
  return (
    <div
      className={cn('ri ri-play', leaving && 'ri-leave', className)}
      style={{ width: size, ['--ri-font' as string]: `${Math.round(size * 0.15)}px` }}
      role="img"
      aria-label="Smart Price AI"
    >
      <svg viewBox="0 25 400 395" aria-hidden>
        <defs>
          <linearGradient id="ri-shell" x1="0" y1="0" x2="1" y2="1">
            <stop offset="0" className="shell-a" />
            <stop offset="1" className="shell-b" />
          </linearGradient>
          <linearGradient id="ri-visor" x1="0" y1="0" x2="0" y2="1">
            <stop offset="0" stopColor="#16364a" />
            <stop offset="1" stopColor="#0a1c29" />
          </linearGradient>
          <linearGradient id="ri-ear" x1="0" y1="0" x2="1" y2="0">
            <stop offset="0" stopColor="#7ff7d6" />
            <stop offset="1" stopColor="#1fae95" />
          </linearGradient>
          <clipPath id="ri-visorclip">
            <rect x="122" y="112" width="156" height="92" rx="44" />
          </clipPath>
        </defs>

        <ellipse id="ri-shadow" className="ri-shadow" cx="200" cy="376" rx="52" ry="7" />
        <ellipse id="ri-thud" className="ri-ring" cx="200" cy="372" rx="64" ry="9" fill="none" strokeWidth="2" />

        <g id="ri-robot" className="ri-robot" strokeWidth="3.5" strokeLinejoin="round">
          <g className="ri-leg">
            <rect x="176" y="318" width="22" height="34" rx="11" fill="url(#ri-shell)" />
            <path d="M160 362 C160 346 199 345 199 359 C199 369 160 371 160 362 Z" fill="url(#ri-shell)" />
          </g>
          <g className="ri-leg">
            <rect x="202" y="318" width="22" height="34" rx="11" fill="url(#ri-shell)" />
            <path d="M201 359 C201 345 240 346 240 362 C240 371 201 369 201 359 Z" fill="url(#ri-shell)" />
          </g>

          {/* bent "hello" arm: shown only while waving; its shoulder hides behind the torso */}
          <g id="ri-hi" strokeLinecap="round" fill="none">
            <path d="M224 254 L274 268" strokeWidth="23" />
            <path d="M224 254 L274 268" stroke="#eef5f9" strokeWidth="16" />
            <g id="ri-fore">
              <path d="M274 268 L300 234" strokeWidth="23" />
              <path d="M274 268 L300 234" stroke="#eef5f9" strokeWidth="16" />
              <ellipse cx="303" cy="226" rx="12" ry="13.5" fill="url(#ri-shell)" strokeWidth="3.5" />
            </g>
          </g>

          <g id="ri-torso">
            <path d="M170 226 C180 219 220 219 230 226 C243 250 245 290 234 314 C225 331 175 331 166 314 C155 290 157 250 170 226 Z" fill="url(#ri-shell)" />
            <path className="ri-shade" d="M229 246 C237 270 236 296 226 316" fill="none" strokeWidth="5" strokeLinecap="round" />
            <rect x="184" y="258" width="32" height="38" rx="14" fill="#eef7fb" stroke="#bfe9df" strokeWidth="2" />
            <circle id="ri-light" cx="200" cy="272" r="5" fill="#4ff0c4" strokeWidth="1.5" />
            <path d="M172 232 C166 240 164 250 166 258" fill="none" stroke="#3fd8b2" strokeWidth="5" strokeLinecap="round" />
            <path d="M228 232 C234 240 236 250 234 258" fill="none" stroke="#3fd8b2" strokeWidth="5" strokeLinecap="round" />
          </g>

          <g id="ri-armL">
            <path d="M172 236 C156 242 144 262 140 284 C138 296 151 299 154 288 C157 272 163 260 174 252" fill="url(#ri-shell)" />
            <ellipse cx="146" cy="297" rx="11" ry="12.5" fill="url(#ri-shell)" />
          </g>
          <g id="ri-armR">
            <path d="M228 236 C244 242 256 262 260 284 C262 296 249 299 246 288 C243 272 237 260 226 252" fill="url(#ri-shell)" />
            <ellipse cx="254" cy="297" rx="11" ry="12.5" fill="url(#ri-shell)" />
          </g>

          <g id="ri-head">
            <g id="ri-bump">
              <g id="ri-tilt">
                <g id="ri-antenna">
                  <path d="M190 88 C186 68 172 58 158 52" fill="none" strokeWidth="6" strokeLinecap="round" />
                  <path d="M190 88 C186 68 172 58 158 52" fill="none" stroke="#e9f4f8" strokeWidth="2.5" strokeLinecap="round" />
                  <circle cx="152" cy="46" r="15" fill="url(#ri-shell)" />
                  <circle id="ri-bulb" cx="152" cy="46" r="8" fill="#4ff0c4" stroke="none" />
                </g>
                <rect className="ri-ear" x="84" y="132" width="24" height="60" rx="12" fill="url(#ri-ear)" />
                <rect className="ri-ear" x="292" y="132" width="24" height="60" rx="12" fill="url(#ri-ear)" />
                <path d="M200 84 C262 84 304 104 306 160 C308 212 270 230 200 230 C130 230 92 212 94 160 C96 104 138 84 200 84 Z" fill="url(#ri-shell)" />
                <path d="M136 98 C150 90 170 88 186 88" fill="none" stroke="#fff" strokeWidth="5" strokeLinecap="round" opacity=".9" />
                <rect x="122" y="112" width="156" height="92" rx="44" fill="url(#ri-visor)" stroke="#3fd8b2" strokeWidth="3" />
                <g clipPath="url(#ri-visorclip)" stroke="none">
                  <rect id="ri-flash" x="122" y="112" width="156" height="92" fill="#4ff0c4" />
                  <rect id="ri-scan" x="122" y="152" width="156" height="6" fill="#9ffbe4" />
                  <path d="M132 124 C160 114 200 114 222 118" fill="none" stroke="#fff" strokeWidth="3" opacity=".12" strokeLinecap="round" />
                </g>
                <g className="ri-face" fill="none" stroke="#4ff0c4" strokeWidth="7" strokeLinecap="round">
                  <g id="ri-eyes">
                    <path pathLength={1} d="M146 162 Q160 140 174 162" />
                    <path pathLength={1} d="M226 162 Q240 140 254 162" />
                  </g>
                  <path className="ri-smile" pathLength={1} d="M189 176 Q200 188 211 176" />
                </g>
              </g>
            </g>
          </g>
        </g>
      </svg>
    </div>
  );
}
