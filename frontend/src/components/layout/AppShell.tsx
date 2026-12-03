import { useEffect } from 'react';
import { Outlet, useLocation } from 'react-router-dom';
import { AnimatePresence, motion } from 'framer-motion';
import { Link } from 'react-router-dom';
import { PanelLeftClose, X } from 'lucide-react';
import { useLanguage } from '@/contexts/LanguageContext';
import { useLayout } from '@/contexts/LayoutContext';
import { usePreferences } from '@/contexts/PreferencesContext';
import { useIsDesktop } from '@/hooks/useMediaQuery';
import { SettingsDialog } from '../settings/SettingsDialog';
import { IconButton } from '../ui/Button';
import { Header } from './Header';
import { ChatBackdrop } from '../brand/ChatBackdrop';
import { Brand, HeadToggle } from './Logo';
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
      <Header />
      <div className="flex min-h-0 flex-1">
        {/* Desktop sidebar */}
        <motion.aside
          initial={false}
          animate={{ width: sidebarCollapsed ? 64 : 272 }}
          transition={{ type: 'spring', duration: 0.35, bounce: 0 }}
          className="hidden shrink-0 overflow-hidden border-r border-line bg-surface lg:block"
        >
          {sidebarCollapsed ? (
            <div className="flex h-full w-16 flex-col">
              <div className="flex h-14 shrink-0 items-center justify-center border-b border-line">
                <HeadToggle label={t.nav.expand} onClick={() => update({ sidebarCollapsed: false })} />
              </div>
              <div className="min-h-0 flex-1">
                <SidebarRail onExpand={() => update({ sidebarCollapsed: false })} />
              </div>
            </div>
          ) : (
            <div className="flex h-full w-[272px] flex-col">
              <div className="flex h-14 shrink-0 items-center justify-between border-b border-line pr-2 pl-3">
                <Link to="/" className="flex min-w-0 items-center rounded-lg px-1 py-1" aria-label={t.app.name}>
                  <Brand icon={32} text={20} />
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
        </motion.aside>

        <main id="main" className="relative isolate flex min-w-0 flex-1 flex-col">
          <ChatBackdrop />
          <Outlet />
        </main>
      </div>

      {/* Mobile drawer */}
      <AnimatePresence>
        {mobileNavOpen && !isDesktop && (
          <div className="fixed inset-0 z-50 lg:hidden">
            <motion.div
              className="absolute inset-0 bg-black/40"
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              onClick={() => setMobileNavOpen(false)}
              aria-hidden
            />
            <motion.aside
              role="dialog"
              aria-modal="true"
              aria-label={t.nav.history}
              initial={{ x: '-100%' }}
              animate={{ x: 0 }}
              exit={{ x: '-100%' }}
              transition={{ type: 'spring', duration: 0.35, bounce: 0 }}
              drag="x"
              dragConstraints={{ left: 0, right: 0 }}
              dragElastic={{ left: 0.5, right: 0 }}
              onDragEnd={(_, info) => (info.offset.x < -80 || info.velocity.x < -500) && setMobileNavOpen(false)}
              className="absolute inset-y-0 left-0 flex w-[min(320px,86vw)] flex-col bg-surface pt-[env(safe-area-inset-top)] shadow-pop"
            >
              <div className="flex h-14 items-center justify-between border-b border-line pr-2 pl-4">
                <Brand icon={28} text={17} />
                <IconButton label={t.nav.closeMenu} onClick={() => setMobileNavOpen(false)}>
                  <X size={20} />
                </IconButton>
              </div>
              <div className="min-h-0 flex-1">
                <SidebarContent onNavigate={() => setMobileNavOpen(false)} />
              </div>
            </motion.aside>
          </div>
        )}
      </AnimatePresence>

      <SettingsDialog />
    </div>
  );
}
