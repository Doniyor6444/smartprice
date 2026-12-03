import { Link } from 'react-router-dom';
import { SquarePen } from 'lucide-react';
import { useLanguage } from '@/contexts/LanguageContext';
import { useLayout } from '@/contexts/LayoutContext';
import { HeadToggle } from './Logo';

/**
 * Mobile-only top bar. On desktop the logo and the menu toggle live at the top of the sidebar.
 * Closed menu = robot head (hover: right arrow); the logo itself is shown inside the drawer.
 */
export function Header() {
  const { t } = useLanguage();
  const { setMobileNavOpen } = useLayout();

  return (
    <header className="z-30 box-content flex h-14 lg:hidden shrink-0 items-center gap-1 border-b border-line bg-surface/85 px-2 pt-[env(safe-area-inset-top)] backdrop-blur-xl sm:px-3">
      <HeadToggle label={t.nav.openMenu} onClick={() => setMobileNavOpen(true)} />

      <Link
        to="/"
        aria-label={t.nav.newChat}
        title={t.nav.newChat}
        className="ml-auto inline-flex size-11 items-center justify-center rounded-lg text-muted transition-colors hover:bg-surface-2 hover:text-ink active:scale-95 lg:hidden"
      >
        <SquarePen size={20} />
      </Link>
    </header>
  );
}
