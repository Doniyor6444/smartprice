import { useMemo, useState } from 'react';
import { NavLink, useMatch, useNavigate } from 'react-router-dom';
import { Moon, PanelLeftOpen, Plus, Search, Settings, Sun, Trash2, X } from 'lucide-react';
import { useChatHistory, type HistoryItem } from '@/contexts/HistoryContext';
import { useLanguage } from '@/contexts/LanguageContext';
import { useLayout } from '@/contexts/LayoutContext';
import { useTheme } from '@/contexts/ThemeContext';
import { useToast } from '@/contexts/ToastContext';
import { cn } from '@/utils/cn';
import { relativeDay } from '@/utils/format';
import { Button, IconButton } from '../ui/Button';
import { StageDot } from '../chat/StageProgress';

/** One press between light and dark; the full choice (with "system") is in Settings. */
function ThemeToggle() {
  const { t } = useLanguage();
  const { resolved, toggle } = useTheme();
  return (
    <IconButton label={t.theme.toggle} onClick={toggle} aria-pressed={resolved === 'dark'}>
      {resolved === 'dark' ? <Sun size={18} /> : <Moon size={18} />}
    </IconButton>
  );
}

/** Sidebar contents; rendered inside the desktop column and inside the mobile drawer. */
export function SidebarContent({ onNavigate }: { onNavigate?: () => void }) {
  const { t } = useLanguage();
  const { items, remove, clear } = useChatHistory();
  const { setSettingsOpen } = useLayout();
  const notify = useToast();
  const navigate = useNavigate();
  const active = useMatch('/p/:id/*');
  const [query, setQuery] = useState('');

  const groups = useMemo(() => {
    const q = query.trim().toLowerCase();
    const filtered = q ? items.filter((i) => i.name.toLowerCase().includes(q)) : items;
    const result: Record<'today' | 'yesterday' | 'earlier', HistoryItem[]> = { today: [], yesterday: [], earlier: [] };
    filtered.forEach((item) => result[relativeDay(item.updatedAt)].push(item));
    return result;
  }, [items, query]);

  const removeItem = (id: string) => {
    remove(id);
    notify(t.toast.removed, 'info');
    if (active?.params.id === id) navigate('/');
  };

  const clearAll = () => {
    if (!window.confirm(t.nav.clearAllConfirm)) return;
    clear();
    notify(t.toast.cleared, 'info');
    if (active) navigate('/');
  };

  const total = groups.today.length + groups.yesterday.length + groups.earlier.length;

  return (
    <div className="flex h-full flex-col">
      <div className="space-y-2 p-3">
        <Button
          className="w-full justify-start"
          icon={<Plus size={17} />}
          onClick={() => {
            navigate('/');
            onNavigate?.();
          }}
        >
          {t.nav.newChat}
        </Button>
        <div className="relative">
          <Search size={15} className="pointer-events-none absolute top-1/2 left-3 -translate-y-1/2 text-subtle" aria-hidden />
          <input
            type="search"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder={t.nav.search}
            aria-label={t.nav.search}
            className="h-10 w-full rounded-lg border border-transparent bg-surface-2 pr-8 pl-9 text-sm outline-none placeholder:text-subtle focus:border-line-strong focus:bg-surface [&::-webkit-search-cancel-button]:hidden"
          />
          {query && (
            <button
              type="button"
              aria-label={t.common.close}
              onClick={() => setQuery('')}
              className="absolute top-1/2 right-2 -translate-y-1/2 rounded p-0.5 text-subtle hover:text-ink"
            >
              <X size={14} />
            </button>
          )}
        </div>
      </div>

      <nav aria-label={t.nav.history} className="scroll-thin min-h-0 flex-1 overflow-y-auto px-2 pb-2">
        {items.length === 0 ? (
          <p className="px-3 py-6 text-[13px] leading-relaxed text-muted">{t.nav.noHistory}</p>
        ) : total === 0 ? (
          <p className="px-3 py-6 text-center text-[13px] text-muted">{t.nav.noResults}</p>
        ) : (
          (['today', 'yesterday', 'earlier'] as const).map(
            (key) =>
              groups[key].length > 0 && (
                <div key={key} className="mb-3">
                  <h3 className="px-3 pt-2 pb-1 text-xs text-subtle">{t.nav[key]}</h3>
                  <ul>
                      {groups[key].map((item) => (
                        <li key={item.id} className="group relative">
                          <NavLink
                            to={item.stage === 'done' ? `/p/${item.id}/report` : item.stage === 'analyzing_market' ? `/p/${item.id}/market` : `/p/${item.id}`}
                            end
                            onClick={onNavigate}
                            className={({ isActive }) =>
                              cn(
                                'flex h-11 items-center gap-2.5 rounded-lg pr-11 pl-3 text-sm transition-colors',
                                isActive || active?.params.id === item.id
                                  ? 'bg-surface-2 font-medium text-ink'
                                  : 'text-muted hover:bg-surface-2/70 hover:text-ink',
                              )
                            }
                          >
                            <StageDot stage={item.stage} />
                            <span className="truncate">{item.name}</span>
                          </NavLink>
                          <IconButton
                            label={t.nav.remove}
                            size="sm"
                            onClick={() => removeItem(item.id)}
                            className="absolute top-1 right-1 opacity-100 hover:text-danger lg:opacity-0 lg:group-hover:opacity-100 lg:focus-visible:opacity-100"
                          >
                            <Trash2 size={14} />
                          </IconButton>
                        </li>
                      ))}
                  </ul>
                </div>
              ),
          )
        )}
      </nav>

      <div className="flex items-center gap-1 p-2 pb-[calc(env(safe-area-inset-bottom)+0.5rem)]">
        <Button variant="ghost" size="sm" className="flex-1 justify-start" icon={<Settings size={15} />}
          onClick={() => {
            onNavigate?.(); // close the mobile drawer so the settings sheet is not stacked on it
            setSettingsOpen(true);
          }}
        >
          {t.nav.settings}
        </Button>
        <ThemeToggle />
        {items.length > 0 && (
          <IconButton label={t.nav.clearAll} onClick={clearAll} className="hover:text-danger">
            <Trash2 size={17} />
          </IconButton>
        )}
      </div>
    </div>
  );
}

/** Narrow rail shown when the desktop sidebar is collapsed: settings stay reachable bottom-left. */
export function SidebarRail({ onExpand }: { onExpand: () => void }) {
  const { t } = useLanguage();
  const { setSettingsOpen } = useLayout();
  const navigate = useNavigate();
  return (
    <div className="flex h-full flex-col items-center gap-1 py-3">
      <IconButton label={t.nav.expand} onClick={onExpand} className="mb-1">
        <PanelLeftOpen size={19} />
      </IconButton>
      <IconButton label={t.nav.newChat} onClick={() => navigate('/')} className="bg-brand !text-brand-ink hover:bg-brand-hover">
        <Plus size={18} />
      </IconButton>
      <IconButton label={t.nav.search} onClick={onExpand}>
        <Search size={18} />
      </IconButton>
      <div className="mt-auto flex flex-col gap-1 pb-[env(safe-area-inset-bottom)]">
        <ThemeToggle />
        <IconButton label={t.nav.settings} onClick={() => setSettingsOpen(true)}>
          <Settings size={18} />
        </IconButton>
      </div>
    </div>
  );
}
