/**
 * Sign-in / sign-up scene: the SmartPrice robot types on a holographic keyboard while a floating
 * "virtual" form fills in, then the form confirms with a check and the robot smiles.
 *  - signin: e-mail, password dots, button press, lock → check;
 *  - signup: picks the account type, fills the name and STIR, button press, check.
 * Wide on purpose (scene, not an icon). SMIL only; with reduced motion the finished state is shown.
 */
import { useId, type ReactNode } from 'react';
import { useReducedMotion } from 'framer-motion';
import { cn } from '@/utils/cn';

type Mode = 'signin' | 'signup';
const LINE = '#1d8a80';
const MINT = '#4ff0c4';
const DUR = '7s';
const LOOP = { dur: DUR, repeatCount: 'indefinite' } as const;
const END = 0.94; // everything resets after this point

interface Script {
  typing: [number, number][]; // windows where the hand taps
  press: number; // button press
  done: number; // check appears
  look: [number, number][]; // [time, eye y-offset]
}
const SCRIPTS: Record<Mode, Script> = {
  signin: { typing: [[0.08, 0.3], [0.34, 0.5]], press: 0.56, done: 0.6, look: [[0, -4], [0.32, 2], [0.53, 9], [END, 9], [1, -4]] },
  signup: { typing: [[0.06, 0.1], [0.16, 0.32], [0.37, 0.5]], press: 0.56, done: 0.6, look: [[0, -8], [0.14, -1], [0.35, 5], [0.53, 10], [END, 10], [1, -8]] },
};

/** Typing taps: the arm rocks around the shoulder in short beats inside the typing windows. */
function tapFrames({ typing, press }: Script) {
  const frames: [number, number][] = [[0, 0]];
  for (const [a, b] of typing) {
    frames.push([a, 0]);
    let up = true;
    for (let t = a + 0.015; t < b; t += 0.015) frames.push([+t.toFixed(3), (up = !up) ? 0 : 3]);
    frames.push([b, 0]);
  }
  frames.push([press - 0.015, 0], [press, 6], [press + 0.02, 0], [1, 0]);
  return { values: frames.map(([, v]) => `${v} 228 246`).join(';'), keyTimes: frames.map(([t]) => t).join(';') };
}

export function RobotAuth({ mode, className }: { mode: Mode; className?: string }) {
  const reduce = useReducedMotion();
  const anim = !reduce;
  const uid = useId().replace(/:/g, '');
  const s = SCRIPTS[mode];
  const tap = tapFrames(s);
  const shell = `url(#${uid}s)`;

  /** Discrete fade-in at `t` (hidden again after END); finished state without motion. */
  const appear = (t: number) => (anim ? <animate attributeName="opacity" values="0;1;0" keyTimes={`0;${t};${END + 0.02}`} calcMode="discrete" {...LOOP} /> : null);
  const hiddenUntil = anim ? 0 : 1;

  return (
    <div className={cn('select-none', className)} role="img" aria-label="Smart Price AI">
      <svg viewBox="0 52 560 318" className="block h-auto w-full overflow-visible" aria-hidden>
        <defs>
          <linearGradient id={`${uid}s`} x1="0" y1="0" x2="1" y2="1">
            <stop offset="0" stopColor="#ffffff" />
            <stop offset="1" stopColor="#dfeaf0" />
          </linearGradient>
          <linearGradient id={`${uid}v`} x1="0" y1="0" x2="0" y2="1">
            <stop offset="0" stopColor="#16364a" />
            <stop offset="1" stopColor="#0a1c29" />
          </linearGradient>
          <linearGradient id={`${uid}e`} x1="0" y1="0" x2="1" y2="0">
            <stop offset="0" stopColor="#7ff7d6" />
            <stop offset="1" stopColor="#1fae95" />
          </linearGradient>
          <linearGradient id={`${uid}h`} x1="0" y1="0" x2="0" y2="1">
            <stop offset="0" stopColor="#ffffff" stopOpacity=".22" />
            <stop offset="1" stopColor="#bffff0" stopOpacity=".08" />
          </linearGradient>
          <linearGradient id={`${uid}b`} x1="0" y1="1" x2="0" y2="0">
            <stop offset="0" stopColor={MINT} stopOpacity=".35" />
            <stop offset="1" stopColor={MINT} stopOpacity="0" />
          </linearGradient>
          <pattern id={`${uid}l`} width="6" height="5" patternUnits="userSpaceOnUse">
            <rect width="6" height="1" fill="#ffffff" opacity=".07" />
          </pattern>
          <filter id={`${uid}g`} x="-30%" y="-30%" width="160%" height="160%">
            <feGaussianBlur stdDeviation="6" />
          </filter>
        </defs>

        {/* ---------------- hologram window ---------------- */}
        <g>
          {anim && <animateTransform attributeName="transform" type="translate" values="0 0;0 -5;0 0" keyTimes="0;.5;1" calcMode="spline" keySplines=".45 0 .55 1;.45 0 .55 1" dur="4.2s" repeatCount="indefinite" />}
          {/* projection beam from the keyboard */}
          <path d="M262 300 L380 300 L520 288 L318 288 Z" fill={`url(#${uid}b)`} opacity=".55" />
          <rect x="302" y="70" width="230" height="218" rx="20" fill={MINT} opacity=".22" filter={`url(#${uid}g)`} />
          <rect x="302" y="70" width="230" height="218" rx="20" fill={`url(#${uid}h)`} stroke="#bffff0" strokeOpacity=".75" strokeWidth="1.6">
            {anim && <animate attributeName="stroke" values="#bffff0;#bffff0;#7dffa8;#7dffa8;#bffff0" keyTimes={`0;${s.done};${s.done + 0.02};${END};1`} {...LOOP} />}
          </rect>
          <rect x="302" y="70" width="230" height="218" rx="20" fill={`url(#${uid}l)`} />
          {/* window dots */}
          <g fill="#ffffff" opacity=".55">
            <circle cx="320" cy="86" r="3" />
            <circle cx="330" cy="86" r="3" />
            <circle cx="340" cy="86" r="3" />
          </g>

          {/* badge: lock → check */}
          <g transform="translate(417 104)">
            <g>
              {anim && <animate attributeName="opacity" values="1;0;1" keyTimes={`0;${s.done};${END + 0.02}`} calcMode="discrete" {...LOOP} />}
              <circle r="17" fill="#ffffff" fillOpacity=".16" stroke="#ffffff" strokeOpacity=".7" strokeWidth="1.5" />
              <rect x="-7" y="-2" width="14" height="11" rx="2.5" fill="#ffffff" />
              <path d="M-4.5 -2 v-4 a4.5 4.5 0 0 1 9 0 v4" fill="none" stroke="#ffffff" strokeWidth="2.4" />
            </g>
            <g opacity={hiddenUntil}>
              {appear(s.done)}
              <circle r="18" fill="#22c58a" stroke="#ffffff" strokeWidth="2" />
              <path d="M-7.5 0 L-2 5.5 L8 -5.5" fill="none" stroke="#ffffff" strokeWidth="3.4" strokeLinecap="round" strokeLinejoin="round" />
              {anim && (
                <circle r="18" fill="none" stroke="#7dffa8" strokeWidth="2" opacity="0">
                  <animate attributeName="r" values="18;18;34;34" keyTimes={`0;${s.done};${s.done + 0.08};1`} {...LOOP} />
                  <animate attributeName="opacity" values="0;0;.9;0;0" keyTimes={`0;${s.done};${s.done + 0.005};${s.done + 0.08};1`} {...LOOP} />
                </circle>
              )}
            </g>
          </g>

          {mode === 'signin' ? (
            <>
              {/* e-mail */}
              <Field y={136} active={[s.typing[0][0], s.typing[0][1]]} anim={anim}>
                <path d="M327 145 h12 v9 h-12 Z M327 145 l6 5 l6 -5" fill="none" stroke="#ffffff" strokeOpacity=".8" strokeWidth="1.5" strokeLinejoin="round" />
                {Array.from({ length: 13 }, (_, i) => (
                  <rect key={i} x={348 + i * 10} y={147} width={i === 5 ? 4 : 7} height="5" rx="2" fill="#ffffff" opacity={hiddenUntil}>
                    {appear(s.typing[0][0] + ((s.typing[0][1] - s.typing[0][0]) * (i + 1)) / 14)}
                  </rect>
                ))}
              </Field>
              {/* password */}
              <Field y={176} active={[s.typing[1][0], s.typing[1][1]]} anim={anim}>
                <rect x="328" y="185" width="10" height="8" rx="2" fill="#ffffff" fillOpacity=".8" />
                <path d="M330 185 v-2.5 a3 3 0 0 1 6 0 v2.5" fill="none" stroke="#ffffff" strokeOpacity=".8" strokeWidth="1.5" />
                {Array.from({ length: 9 }, (_, i) => (
                  <circle key={i} cx={352 + i * 13} cy="190" r="4" fill="#ffffff" opacity={hiddenUntil}>
                    {appear(s.typing[1][0] + ((s.typing[1][1] - s.typing[1][0]) * (i + 1)) / 10)}
                  </circle>
                ))}
              </Field>
              <PressButton y={222} press={s.press} anim={anim} />
              <rect x="372" y="268" width="90" height="4" rx="2" fill="#ffffff" opacity=".3" />
            </>
          ) : (
            <>
              {/* account type: two cards, the second gets picked */}
              {[0, 1].map((i) => (
                <g key={i}>
                  <rect x={320 + i * 100} y="132" width="94" height="36" rx="10" fill="#ffffff" fillOpacity=".1" stroke="#ffffff" strokeOpacity=".45" strokeWidth="1.3" />
                  <circle cx={336 + i * 100} cy="150" r="7" fill="none" stroke="#ffffff" strokeOpacity=".7" strokeWidth="1.5" />
                  <rect x={349 + i * 100} y="145" width={i ? 50 : 42} height="4" rx="2" fill="#ffffff" opacity=".75" />
                  <rect x={349 + i * 100} y="153" width={i ? 36 : 30} height="3.5" rx="1.75" fill="#ffffff" opacity=".4" />
                </g>
              ))}
              <g opacity={hiddenUntil}>
                {appear(s.typing[0][1])}
                <rect x="420" y="132" width="94" height="36" rx="10" fill={MINT} fillOpacity=".22" stroke={MINT} strokeWidth="2" />
                <circle cx="436" cy="150" r="4" fill={MINT} />
              </g>
              {/* company name */}
              <Field y={178} active={[s.typing[1][0], s.typing[1][1]]} anim={anim}>
                <path d="M328 196 v-10 h7 v10 M335 196 v-7 h5 v7 M326 196 h16" fill="none" stroke="#ffffff" strokeOpacity=".8" strokeWidth="1.5" strokeLinejoin="round" />
                {Array.from({ length: 12 }, (_, i) => (
                  <rect key={i} x={350 + i * 11} y={189} width={i === 4 ? 4 : 8} height="5" rx="2" fill="#ffffff" opacity={hiddenUntil}>
                    {appear(s.typing[1][0] + ((s.typing[1][1] - s.typing[1][0]) * (i + 1)) / 13)}
                  </rect>
                ))}
              </Field>
              {/* STIR: 9 digits */}
              <Field y={214} active={[s.typing[2][0], s.typing[2][1]]} anim={anim}>
                <text x="326" y="232" fill="#ffffff" fillOpacity=".8" fontSize="9" fontWeight="700" fontFamily="system-ui, sans-serif">
                  STIR
                </text>
                {Array.from({ length: 9 }, (_, i) => (
                  <rect key={i} x={356 + i * 15} y={223} width="9" height="11" rx="2.5" fill="#ffffff" opacity={hiddenUntil}>
                    {appear(s.typing[2][0] + ((s.typing[2][1] - s.typing[2][0]) * (i + 1)) / 10)}
                  </rect>
                ))}
              </Field>
              <PressButton y={252} press={s.press} anim={anim} />
            </>
          )}
        </g>

        {/* ---------------- holographic keyboard ---------------- */}
        <g>
          <path d="M226 296 L350 296 L372 322 L214 322 Z" fill={MINT} fillOpacity=".16" stroke="#bffff0" strokeOpacity=".8" strokeWidth="1.4" strokeLinejoin="round" />
          <g stroke="#bffff0" strokeOpacity=".45" strokeWidth="1">
            <path d="M224 304.5 H353 M220 313 H361" />
            {Array.from({ length: 9 }, (_, i) => (
              <path key={i} d={`M${240 + i * 14} 296 L${236 + i * 15.5} 322`} />
            ))}
          </g>
          {anim && (
            <rect x="214" y="296" width="158" height="26" fill={MINT} opacity="0">
              <animate attributeName="opacity" values="0;0;.25;0;0" keyTimes={`0;${s.press - 0.01};${s.press};${s.press + 0.04};1`} {...LOOP} />
            </rect>
          )}
        </g>

        {/* ---------------- robot ---------------- */}
        <g transform="translate(8 38) scale(0.86)">
          <g stroke={LINE} strokeWidth="3.5" strokeLinejoin="round">
            {anim && <animateTransform attributeName="transform" type="translate" values="0 0;0 -4;0 0" keyTimes="0;.5;1" calcMode="spline" keySplines=".45 0 .55 1;.45 0 .55 1" dur="3.4s" repeatCount="indefinite" />}
            <ellipse cx="200" cy="378" rx="56" ry="7" fill="rgb(0 0 0 / 0.2)" stroke="none" />
            <rect x="176" y="318" width="22" height="34" rx="11" fill={shell} />
            <path d="M160 362 C160 346 199 345 199 359 C199 369 160 371 160 362 Z" fill={shell} />
            <rect x="202" y="318" width="22" height="34" rx="11" fill={shell} />
            <path d="M201 359 C201 345 240 346 240 362 C240 371 201 369 201 359 Z" fill={shell} />

            <path d="M170 226 C180 219 220 219 230 226 C243 250 245 290 234 314 C225 331 175 331 166 314 C155 290 157 250 170 226 Z" fill={shell} />
            <path d="M229 246 C237 270 236 296 226 316" fill="none" stroke="#cfdfe9" strokeWidth="5" strokeLinecap="round" />
            <rect x="184" y="258" width="32" height="38" rx="14" fill="#eef7fb" stroke="#bfe9df" strokeWidth="2" />
            <circle cx="200" cy="272" r="5" fill={MINT} strokeWidth="1.5">
              {anim && <animate attributeName="opacity" values="1;.4;1" dur="1.4s" repeatCount="indefinite" />}
            </circle>
            <path d="M172 232 C166 240 164 250 166 258" fill="none" stroke="#3fd8b2" strokeWidth="5" strokeLinecap="round" />
            <path d="M228 232 C234 240 236 250 234 258" fill="none" stroke="#3fd8b2" strokeWidth="5" strokeLinecap="round" />

            {/* left arm relaxed */}
            <path d="M172 236 C156 242 144 262 140 284 C138 296 151 299 154 288 C157 272 163 260 174 252" fill={shell} />
            <ellipse cx="146" cy="297" rx="11" ry="12.5" fill={shell} />

            {/* right arm typing on the keyboard */}
            <g>
              {anim && <animateTransform attributeName="transform" type="rotate" values={tap.values} keyTimes={tap.keyTimes} {...LOOP} />}
              <path d="M226 246 Q262 252 266 296" fill="none" strokeWidth="23" strokeLinecap="round" />
              <path d="M226 246 Q262 252 266 296" fill="none" stroke="#eef5f9" strokeWidth="16" strokeLinecap="round" />
              <ellipse cx="268" cy="302" rx="12" ry="11" fill={shell} />
            </g>

            {/* head turned towards the window */}
            <g transform="rotate(-3 200 230)">
              <path d="M190 88 C186 68 172 58 158 52" fill="none" strokeWidth="6" strokeLinecap="round" />
              <path d="M190 88 C186 68 172 58 158 52" fill="none" stroke="#e9f4f8" strokeWidth="2.5" strokeLinecap="round" />
              <circle cx="152" cy="46" r="15" fill={shell} />
              <circle cx="152" cy="46" r="8" fill={MINT} stroke="none">
                {anim && <animate attributeName="opacity" values="1;.35;1" dur="1.6s" repeatCount="indefinite" />}
              </circle>
              <rect x="84" y="132" width="24" height="60" rx="12" fill={`url(#${uid}e)`} />
              <rect x="292" y="132" width="24" height="60" rx="12" fill={`url(#${uid}e)`} />
              <path d="M200 84 C262 84 304 104 306 160 C308 212 270 230 200 230 C130 230 92 212 94 160 C96 104 138 84 200 84 Z" fill={shell} />
              <path d="M136 98 C150 90 170 88 186 88" fill="none" stroke="#fff" strokeWidth="5" strokeLinecap="round" opacity=".9" />
              <rect x="122" y="112" width="156" height="92" rx="44" fill={`url(#${uid}v)`} stroke="#3fd8b2" strokeWidth="3" />

              {/* focused eyes, looking right at the field being filled */}
              <g fill={MINT} stroke="none" transform={`translate(22 ${s.look[s.look.length - 2][1]})`}>
                {anim && <animateTransform attributeName="transform" type="translate" values={s.look.map(([, y]) => `22 ${y}`).join(';')} keyTimes={s.look.map(([t]) => t).join(';')} {...LOOP} />}
                <g opacity={anim ? 1 : 0}>
                  {anim && <animate attributeName="opacity" values="1;0;1" keyTimes={`0;${s.done};${END + 0.02}`} calcMode="discrete" {...LOOP} />}
                  {[160, 228].map((cx) => (
                    <ellipse key={cx} cx={cx} cy="158" rx="10" ry="11">
                      {anim && <animate attributeName="ry" values="11;11;1.5;11;11" keyTimes="0;.47;.5;.53;1" dur="3.7s" repeatCount="indefinite" />}
                    </ellipse>
                  ))}
                </g>
              </g>
              {/* happy eyes when done */}
              <g fill="none" stroke={MINT} strokeWidth="7" strokeLinecap="round">
                <g opacity={hiddenUntil}>
                  {appear(s.done)}
                  <path d="M156 164 Q170 142 184 164" />
                  <path d="M224 164 Q238 142 252 164" />
                </g>
                <path d="M198 182 Q210 191 222 182" strokeWidth="6" />
              </g>
            </g>
          </g>
        </g>
      </svg>
    </div>
  );
}

/** Input on the hologram; its border brightens while it is being typed into. */
function Field({ y, active, anim, children }: { y: number; active: [number, number]; anim: boolean; children: ReactNode }) {
  return (
    <g>
      <rect x="318" y={y} width="198" height="28" rx="9" fill="#ffffff" fillOpacity=".1" stroke="#ffffff" strokeOpacity=".45" strokeWidth="1.3">
        {anim && <animate attributeName="stroke" values="#ffffff;#4ff0c4;#ffffff" keyTimes={`0;${active[0]};${active[1]}`} calcMode="discrete" {...LOOP} />}
        {anim && <animate attributeName="stroke-opacity" values=".45;1;.45" keyTimes={`0;${active[0]};${active[1]}`} calcMode="discrete" {...LOOP} />}
      </rect>
      {children}
    </g>
  );
}

function PressButton({ y, press, anim }: { y: number; press: number; anim: boolean }) {
  return (
    <g>
      <rect x="318" y={y} width="198" height="28" rx="14" fill={MINT} fillOpacity=".85">
        {anim && <animate attributeName="fill-opacity" values=".85;.85;1;.85;.85" keyTimes={`0;${press - 0.005};${press};${press + 0.03};1`} {...LOOP} />}
      </rect>
      <rect x="390" y={y + 11.5} width="54" height="5" rx="2.5" fill="#0d4a4f" opacity=".8" />
    </g>
  );
}
