/**
 * /admin shell (FRONTEND_GUIDE §4): its own data-dense layout — side menu on desktop, a scrollable
 * tab row on tablets/phones — plus the admin guard (role === 'admin', otherwise the admin sign-in).
 */
import { Navigate, NavLink, Outlet, useLocation } from 'react-router-dom';
import { AlertTriangle, ArrowLeftRight, BookOpenCheck, Building2, Factory, LayoutDashboard, LayoutGrid, LogOut, Moon, Store, Sun, Users } from 'lucide-react';
import { RobotHead } from '@/components/brand/RobotHead';
import { Button, IconButton } from '@/components/ui/Button';
import { useAdminAuth } from '@/contexts/AdminAuthContext';
import { useLanguage } from '@/contexts/LanguageContext';
import { useTheme } from '@/contexts/ThemeContext';
import { AuthSplash } from '@/pages/AuthPage';
import { cn } from '@/utils/cn';
import { ErrorState } from './ui';

export function AdminLayout() {
  const { t } = useLanguage();
  const { status, admin, logout, retry } = useAdminAuth();
  const { resolved, setPreference } = useTheme();
  const location = useLocation();

  if (status === 'loading')
    return (
      <div className="flex min-h-dvh items-center justify-center">
        <AuthSplash text={t.auth.checking} />
      </div>
    );
  if (status === 'error')
    return (
      <div className="flex min-h-dvh items-center justify-center">
        <ErrorState error={null} onRetry={retry} />
      </div>
    );
  if (status !== 'ready') return <Navigate to="/admin/login" replace state={{ from: location.pathname + location.search }} />;

  const groups: { title?: string; items: { to: string; label: string; icon: typeof Users; end?: boolean }[] }[] = [
    {
      items: [
        { to: '/admin', label: t.admin.nav.overview, icon: LayoutDashboard, end: true },
        { to: '/admin/users', label: t.admin.nav.users, icon: Users },
        { to: '/admin/organizations', label: t.admin.nav.organizations, icon: Building2 },
        { to: '/admin/registry', label: t.admin.nav.registry, icon: BookOpenCheck },
        { to: '/admin/catalog', label: t.admin.nav.catalog, icon: LayoutGrid },
      ],
    },
    {
      title: t.admin.nav.regulator,
      items: [
        { to: '/admin/regulator/monopolists', label: t.admin.nav.monopolists, icon: Factory },
        { to: '/admin/regulator/alerts', label: t.admin.nav.alerts, icon: AlertTriangle },
        { to: '/admin/market', label: t.admin.nav.market, icon: Store },
      ],
    },
  ];
  const all = groups.flatMap((g) => g.items);
  const link = (active: boolean) =>
    cn('flex items-center gap-2.5 rounded-lg px-3 text-sm transition-colors', active ? 'bg-[#1c7f86] font-medium text-white' : 'text-muted hover:bg-surface-2 hover:text-ink');

  return (
    <div className="flex h-dvh bg-bg">
      <aside className="hidden w-60 shrink-0 flex-col border-r border-line bg-surface lg:flex">
        <div className="flex h-16 items-center gap-2.5 border-b border-line px-4">
          <RobotHead size={30} />
          <div className="leading-tight">
            <p className="text-sm font-bold">Smart Price AI</p>
            <p className="text-[11px] font-semibold tracking-wider text-[#1c7f86] uppercase dark:text-[#5fd3da]">{t.admin.panel}</p>
          </div>
        </div>
        <nav className="scroll-thin flex-1 space-y-5 overflow-y-auto p-3" aria-label={t.admin.panel}>
          {groups.map((group, i) => (
            <div key={i} className="space-y-1">
              {group.title && <p className="px-3 pb-1 text-[11px] font-semibold tracking-wide text-subtle uppercase">{group.title}</p>}
              {group.items.map(({ to, label, icon: Icon, end }) => (
                <NavLink key={to} to={to} end={end} className={({ isActive }) => cn(link(isActive), 'h-9')}>
                  <Icon size={16} aria-hidden />
                  {label}
                </NavLink>
              ))}
            </div>
          ))}
        </nav>
        <div className="space-y-1 border-t border-line p-3">
          <NavLink to="/" className="flex h-9 items-center gap-2.5 rounded-lg px-3 text-sm text-muted hover:bg-surface-2 hover:text-ink">
            <ArrowLeftRight size={16} aria-hidden /> {t.admin.backToApp}
          </NavLink>
        </div>
      </aside>

      <div className="flex min-w-0 flex-1 flex-col">
        <header className="flex h-16 shrink-0 items-center gap-3 border-b border-line bg-surface/85 px-4 backdrop-blur sm:px-6">
          <span className="lg:hidden">
            <RobotHead size={28} />
          </span>
          <p className="min-w-0 flex-1 truncate text-sm text-muted">
            <span className="font-medium text-ink">{admin?.name}</span> · {admin?.email}
          </p>
          <IconButton label={t.theme.toggle} onClick={() => setPreference(resolved === 'dark' ? 'light' : 'dark')}>
            {resolved === 'dark' ? <Sun size={18} /> : <Moon size={18} />}
          </IconButton>
          <Button variant="outline" size="sm" icon={<LogOut size={14} />} onClick={logout}>
            <span className="max-sm:hidden">{t.admin.logout}</span>
          </Button>
        </header>
        <nav className="no-scrollbar flex shrink-0 gap-1.5 overflow-x-auto border-b border-line bg-surface px-3 py-2 lg:hidden" aria-label={t.admin.panel}>
          {all.map(({ to, label, icon: Icon, end }) => (
            <NavLink key={to} to={to} end={end} className={({ isActive }) => cn(link(isActive), 'h-8 shrink-0 whitespace-nowrap')}>
              <Icon size={15} aria-hidden />
              {label}
            </NavLink>
          ))}
        </nav>
        <main className="scroll-thin min-h-0 flex-1 overflow-y-auto">
          <div className="mx-auto w-full max-w-7xl space-y-5 px-4 py-6 sm:px-6 sm:py-8">
            <Outlet />
          </div>
        </main>
      </div>
    </div>
  );
}
