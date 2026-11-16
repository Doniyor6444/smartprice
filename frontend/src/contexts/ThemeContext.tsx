import { createContext, useCallback, useContext, useEffect, useMemo, useState, type ReactNode } from 'react';
import { readString, writeString } from '@/utils/storage';

export type ThemePreference = 'light' | 'dark' | 'system';
const KEY = 'smp.theme';

interface ThemeValue {
  preference: ThemePreference;
  resolved: 'light' | 'dark';
  setPreference: (value: ThemePreference) => void;
  toggle: () => void;
}

const ThemeContext = createContext<ThemeValue | null>(null);
const media = () => window.matchMedia('(prefers-color-scheme: dark)');

export function ThemeProvider({ children }: { children: ReactNode }) {
  const [preference, setPreferenceState] = useState<ThemePreference>(
    () => (readString(KEY) as ThemePreference | null) ?? 'light',
  );
  const [systemDark, setSystemDark] = useState(() => media().matches);

  useEffect(() => {
    const query = media();
    const onChange = () => setSystemDark(query.matches);
    query.addEventListener('change', onChange);
    return () => query.removeEventListener('change', onChange);
  }, []);

  const resolved = preference === 'system' ? (systemDark ? 'dark' : 'light') : preference;

  useEffect(() => {
    const root = document.documentElement;
    document.querySelector('meta[name=theme-color]')?.setAttribute('content', resolved === 'dark' ? '#0c0f0e' : '#f6f7f4');
    if (root.classList.contains('dark') === (resolved === 'dark')) return;
    // Animate colours only during the switch, so normal interactions stay snappy.
    root.classList.add('theme-transition');
    root.classList.toggle('dark', resolved === 'dark');
    const timer = window.setTimeout(() => root.classList.remove('theme-transition'), 260);
    return () => window.clearTimeout(timer);
  }, [resolved]);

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
