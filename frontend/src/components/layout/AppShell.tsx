import { useEffect } from 'react';
import { Outlet, useLocation } from 'react-router-dom';
import { Menu, PanelLeftClose, X } from 'lucide-react';
import { Link } from 'react-router-dom';
import { useLanguage } from '@/contexts/LanguageContext';
import { useLayout } from '@/contexts/LayoutContext';
import { usePreferences } from '@/contexts/PreferencesContext';
import { useIsDesktop } from '@/hooks/useMediaQuery';
import { cn } from '@/utils/cn';
import { SettingsDialog } from '../settings/SettingsDialog';
import { IconButton } from '../ui/Button';
import { Brand } from './Logo';
import { SidebarContent, SidebarRail } from './Sidebar';

export function AppShell() {
  const { t } = useLanguage();
  const { sidebarCollapsed, update } = usePreferences();
  const { mobileNavOpen, setMobileNavOpen } = useLayout();
  const isDesktop = useIsDesktop();
  const location = useLocation();

  // Close the drawer on navigation and when the viewport grows to desktop.
  useEffect(() => setMobileNavOpen(false), [location.pathname, isDesktop, setMobileNavOpen]);

  useEffect(() => {
    if (!mobileNavOpen) return;
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && setMobileNavOpen(false);
    document.addEventListener('keydown', onKey);
    return () => document.removeEventListener('keydown', onKey);
  }, [mobileNavOpen, setMobileNavOpen]);

  return (
    <div className="flex h-dvh flex-col">
      <a
        href="#main"
        className="sr-only z-[80] rounded-lg bg-brand px-3 py-2 text-brand-ink focus:not-sr-only focus:fixed focus:top-2 focus:left-2"
      >
        Skip to content
      </a>
      <div className="flex min-h-0 flex-1">
        {/* Desktop sidebar */}
        <aside
          className={cn(
            'z-10 hidden shrink-0 overflow-hidden bg-surface shadow-card transition-[width] duration-200 lg:block',
            sidebarCollapsed ? 'w-16' : 'w-[272px]',
          )}
        >
          {sidebarCollapsed ? (
            <div className="h-full w-16">
              <SidebarRail onExpand={() => update({ sidebarCollapsed: false })} />
            </div>
          ) : (
            <div className="flex h-full w-[272px] flex-col">
              <div className="flex h-16 shrink-0 items-center justify-between pr-2 pl-4">
                <Link to="/" aria-label={t.app.name} className="rounded-lg">
                  <Brand icon={28} text={16} />
                </Link>
                <IconButton label={t.nav.collapse} onClick={() => update({ sidebarCollapsed: true })}>
                  <PanelLeftClose size={19} />
                </IconButton>
              </div>
              <div className="min-h-0 flex-1">
                <SidebarContent />
              </div>
            </div>
          )}
        </aside>

        <main id="main" className="relative flex min-w-0 flex-1 flex-col">
          {/* Phones have no header: one floating button opens the menu (history, new calculation, settings). */}
          <button
            type="button"
            aria-label={t.nav.openMenu}
            onClick={() => setMobileNavOpen(true)}
            className="absolute top-[calc(env(safe-area-inset-top)+0.75rem)] left-3 z-30 flex size-11 items-center justify-center rounded-full bg-surface text-ink shadow-card active:scale-95 lg:hidden"
          >
            <Menu size={20} />
          </button>
          <Outlet />
        </main>
      </div>

      {/* Mobile drawer */}
      {mobileNavOpen && !isDesktop && (
        <div className="fixed inset-0 z-50 lg:hidden">
          <div className="absolute inset-0 animate-fade bg-black/40" onClick={() => setMobileNavOpen(false)} aria-hidden />
          <aside
            role="dialog"
            aria-modal="true"
            aria-label={t.nav.history}
            className="absolute inset-y-0 left-0 flex w-[min(320px,86vw)] animate-drawer flex-col bg-surface pt-[env(safe-area-inset-top)] shadow-pop"
          >
            <div className="flex h-14 items-center justify-between pr-2 pl-4">
              <Brand icon={24} text={15} />
              <IconButton label={t.nav.closeMenu} onClick={() => setMobileNavOpen(false)}>
                <X size={20} />
              </IconButton>
            </div>
            <div className="min-h-0 flex-1">
              <SidebarContent onNavigate={() => setMobileNavOpen(false)} />
            </div>
          </aside>
        </div>
      )}

      <SettingsDialog />
    </div>
  );
}
