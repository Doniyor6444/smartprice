import { Monitor, Moon, RefreshCw, Sun, Trash2, Wifi, WifiOff } from 'lucide-react';
import { useAuth } from '@/contexts/AuthContext';
import { useLanguage } from '@/contexts/LanguageContext';
import { useLayout } from '@/contexts/LayoutContext';
import { usePreferences } from '@/contexts/PreferencesContext';
import { useTheme, type ThemePreference } from '@/contexts/ThemeContext';
import { clearAppStorage } from '@/utils/storage';
import { Button } from '../ui/Button';
import { Segmented, Switch } from '../ui/Controls';
import { Dialog } from '../ui/Dialog';
import { ProfileSection } from './ProfileSection';

function Section({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <section className="border-t border-line py-4 first:border-t-0 first:pt-1">
      <h3 className="mb-3 text-xs font-semibold tracking-wide text-subtle uppercase">{title}</h3>
      <div className="space-y-3">{children}</div>
    </section>
  );
}

export function SettingsDialog() {
  const { settingsOpen, setSettingsOpen, apiMode, apiUrl } = useLayout();
  const { t } = useLanguage();
  const { preference, setPreference } = useTheme();
  const { enterToSend, update } = usePreferences();
  const { logout } = useAuth();
  const close = () => setSettingsOpen(false);

  const resetAll = async () => {
    if (!window.confirm(t.settings.resetConfirm)) return;
    await logout().catch(() => undefined);
    clearAppStorage();
    window.location.assign('/login');
  };

  return (
    <Dialog open={settingsOpen} onClose={close} title={t.settings.title} closeLabel={t.common.close}>
      <Section title={t.profile.title}>
        <ProfileSection onLoggedOut={close} />
      </Section>

      <Section title={t.settings.appearance}>
        <div>
          <p className="mb-2 text-sm font-medium">{t.settings.theme}</p>
          <Segmented<ThemePreference>
            label={t.settings.theme}
            value={preference}
            onChange={setPreference}
            options={[
              { value: 'light', label: t.theme.light, icon: <Sun size={15} /> },
              { value: 'dark', label: t.theme.dark, icon: <Moon size={15} /> },
              { value: 'system', label: t.theme.system, icon: <Monitor size={15} /> },
            ]}
          />
        </div>
      </Section>

      <Section title={t.settings.chat}>
        <Switch
          checked={enterToSend}
          onChange={(value) => update({ enterToSend: value })}
          label={t.settings.enterToSend}
          description={t.settings.enterToSendDesc}
        />
      </Section>

      <Section title={t.settings.connection}>
        <div className="flex items-start gap-3 rounded-xl bg-surface-2 p-3">
          {apiMode === 'live' ? (
            <Wifi size={18} className="mt-0.5 shrink-0 text-brand-text" aria-hidden />
          ) : (
            <WifiOff size={18} className="mt-0.5 shrink-0 text-warn-ink" aria-hidden />
          )}
          <div className="min-w-0 text-sm">
            <p className="font-medium">{apiMode === 'live' ? t.settings.modeLive : t.settings.modeDemo}</p>
            <p className="mt-0.5 truncate font-mono text-xs text-muted">{apiUrl}</p>
          </div>
        </div>
        <Button variant="outline" size="sm" icon={<RefreshCw size={14} />} onClick={() => window.location.reload()}>
          {t.settings.reconnect}
        </Button>
      </Section>

      <Section title={t.settings.data}>
        <div className="flex items-center justify-between gap-4">
          <p className="text-[13px] text-muted">{t.settings.resetDesc}</p>
          <Button variant="danger" size="sm" icon={<Trash2 size={14} />} onClick={resetAll}>
            {t.settings.reset}
          </Button>
        </div>
      </Section>
    </Dialog>
  );
}
