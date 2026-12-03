import { createContext, useCallback, useContext, useEffect, useMemo, useState, type ReactNode } from 'react';
import { readString, writeString } from '@/utils/storage';

export type ThemePreference = 'light' | 'dark' | 'system';
const KEY = 'smp.theme';
const THEME_COLOR = { light: '#f6f7f4', dark: '#0c0f0e' };
const REVEAL_MS = 480;
const FALLBACK_MS = 260;
/** A pointer press older than this did not cause the switch (keyboard, or the system changing its own theme). */
const POINTER_FRESH_MS = 1000;

interface ThemeValue {
  preference: ThemePreference;
  resolved: 'light' | 'dark';
  setPreference: (value: ThemePreference) => void;
  toggle: () => void;
}

const ThemeContext = createContext<ThemeValue | null>(null);
const media = () => window.matchMedia('(prefers-color-scheme: dark)');

/** Where the user last pressed: the new theme spreads out from that point. */
let lastPress: { x: number; y: number; at: number } | null = null;

function applyTheme(theme: 'light' | 'dark'): void {
  document.documentElement.classList.toggle('dark', theme === 'dark');
  document.querySelector('meta[name=theme-color]')?.setAttribute('content', THEME_COLOR[theme]);
}

/** Centre of the control that triggered the switch: the press point, else the focused element, else the screen. */
function switchOrigin(): { x: number; y: number } {
  if (lastPress && performance.now() - lastPress.at < POINTER_FRESH_MS) return lastPress;
  const focused = document.activeElement;
  if (focused instanceof HTMLElement && focused !== document.body) {
    const box = focused.getBoundingClientRect();
    if (box.width > 0) return { x: box.left + box.width / 2, y: box.top + box.height / 2 };
  }
  return { x: window.innerWidth / 2, y: window.innerHeight / 2 };
}

/**
 * Changes the theme as one movement: the browser photographs the page, the colours are swapped underneath,
 * and the new page is revealed in a circle growing from the control that was pressed. Every element changes
 * together, which per-element colour transitions cannot do (shadows, icons and images would snap).
 * Browsers without view transitions, and people who asked for less motion, get a short colour fade instead.
 */
function switchTheme(theme: 'light' | 'dark'): void {
  const root = document.documentElement;
  if (root.classList.contains('dark') === (theme === 'dark')) return;

  const reduceMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  if (typeof document.startViewTransition !== 'function' || reduceMotion) {
    root.classList.add('theme-transition');
    applyTheme(theme);
    window.setTimeout(() => root.classList.remove('theme-transition'), FALLBACK_MS);
    return;
  }

  const { x, y } = switchOrigin();
  const radius = Math.hypot(Math.max(x, window.innerWidth - x), Math.max(y, window.innerHeight - y));
  const transition = document.startViewTransition(() => applyTheme(theme));
  transition.ready
    .then(() => {
      root.animate(
        { clipPath: [`circle(0px at ${x}px ${y}px)`, `circle(${radius}px at ${x}px ${y}px)`] },
        { duration: REVEAL_MS, easing: 'cubic-bezier(0.4, 0, 0.2, 1)', pseudoElement: '::view-transition-new(root)' },
      );
    })
    // The transition is skipped when the tab is hidden; the theme itself has still been applied.
    .catch(() => undefined);
}

export function ThemeProvider({ children }: { children: ReactNode }) {
  const [preference, setPreferenceState] = useState<ThemePreference>(
    () => (readString(KEY) as ThemePreference | null) ?? 'light',
  );
  const [systemDark, setSystemDark] = useState(() => media().matches);

  useEffect(() => {
    const query = media();
    const onChange = () => setSystemDark(query.matches);
    query.addEventListener('change', onChange);
    const onPress = (e: PointerEvent) => (lastPress = { x: e.clientX, y: e.clientY, at: performance.now() });
    window.addEventListener('pointerdown', onPress, { capture: true, passive: true });
    return () => {
      query.removeEventListener('change', onChange);
      window.removeEventListener('pointerdown', onPress, { capture: true });
    };
  }, []);

  const resolved = preference === 'system' ? (systemDark ? 'dark' : 'light') : preference;

  useEffect(() => switchTheme(resolved), [resolved]);

  const setPreference = useCallback((value: ThemePreference) => {
    setPreferenceState(value);
    writeString(KEY, value);
  }, []);
  const toggle = useCallback(() => setPreference(resolved === 'dark' ? 'light' : 'dark'), [resolved, setPreference]);

  const value = useMemo(() => ({ preference, resolved, setPreference, toggle }), [preference, resolved, setPreference, toggle]);
  return <ThemeContext.Provider value={value}>{children}</ThemeContext.Provider>;
}

export function useTheme() {
  const value = useContext(ThemeContext);
  if (!value) throw new Error('useTheme must be used inside ThemeProvider');
  return value;
}
