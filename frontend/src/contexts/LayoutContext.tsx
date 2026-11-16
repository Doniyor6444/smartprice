import { createContext, useContext, useMemo, useState, type ReactNode } from 'react';
import { API_URL, type ApiMode } from '@/api';

interface LayoutValue {
  mobileNavOpen: boolean;
  setMobileNavOpen: (open: boolean) => void;
  settingsOpen: boolean;
  setSettingsOpen: (open: boolean) => void;
  /** Which transport the app is using (chosen once at startup). */
  apiMode: ApiMode;
  apiUrl: string;
}

const LayoutContext = createContext<LayoutValue | null>(null);

export function LayoutProvider({ apiMode, children }: { apiMode: ApiMode; children: ReactNode }) {
  const [mobileNavOpen, setMobileNavOpen] = useState(false);
  const [settingsOpen, setSettingsOpen] = useState(false);
  const value = useMemo(
    () => ({ mobileNavOpen, setMobileNavOpen, settingsOpen, setSettingsOpen, apiMode, apiUrl: API_URL }),
    [mobileNavOpen, settingsOpen, apiMode],
  );
  return <LayoutContext.Provider value={value}>{children}</LayoutContext.Provider>;
}

export function useLayout() {
  const value = useContext(LayoutContext);
  if (!value) throw new Error('useLayout must be used inside LayoutProvider');
  return value;
}
