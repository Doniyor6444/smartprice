import { Link } from 'react-router-dom';
import { Menu, PanelLeftClose, PanelLeftOpen, SquarePen } from 'lucide-react';
import { useLanguage } from '@/contexts/LanguageContext';
import { useLayout } from '@/contexts/LayoutContext';
import { usePreferences } from '@/contexts/PreferencesContext';
import { IconButton } from '../ui/Button';
import { Brand } from './Logo';

/** Theme and settings live in the sidebar (bottom-left), not here. */
export function Header() {
  const { t } = useLanguage();
  const { sidebarCollapsed, update } = usePreferences();
  const { setMobileNavOpen } = useLayout();

  return (
    <header className="z-30 box-content flex h-14 shrink-0 items-center gap-1 border-b border-line bg-surface/85 px-2 pt-[env(safe-area-inset-top)] backdrop-blur-xl sm:px-3">
      <IconButton label={t.nav.openMenu} className="lg:hidden" onClick={() => setMobileNavOpen(true)}>
        <Menu size={20} />
      </IconButton>
      <IconButton
        label={sidebarCollapsed ? t.nav.expand : t.nav.collapse}
        className="max-lg:hidden"
        onClick={() => update({ sidebarCollapsed: !sidebarCollapsed })}
      >
        {sidebarCollapsed ? <PanelLeftOpen size={19} /> : <PanelLeftClose size={19} />}
      </IconButton>

      <Link to="/" className="ml-1 flex min-w-0 items-center rounded-lg px-1 py-1" aria-label={t.app.name}>
        <span className="sm:hidden"><Brand icon={26} text={16} /></span>
        <span className="max-sm:hidden"><Brand icon={28} text={17} /></span>
      </Link>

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
