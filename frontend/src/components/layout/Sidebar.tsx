import { useMemo, useState } from 'react';
import { NavLink, useMatch, useNavigate } from 'react-router-dom';
import { AnimatePresence, motion } from 'framer-motion';
import { LineChart, MessageSquareText, Plus, Search, Settings, Trash2, X } from 'lucide-react';
import { useAuth } from '@/contexts/AuthContext';
import { useChatHistory, type HistoryItem } from '@/contexts/HistoryContext';
import { useLanguage } from '@/contexts/LanguageContext';
import { useLayout } from '@/contexts/LayoutContext';
import { useToast } from '@/contexts/ToastContext';
import { cn } from '@/utils/cn';
import { relativeDay } from '@/utils/format';
import { UserAvatar } from '../settings/ProfileSection';
import { Button, IconButton } from '../ui/Button';
import { StageDot } from '../chat/StageProgress';

/** Sidebar contents; rendered inside the desktop column and inside the mobile drawer. */
export function SidebarContent({ onNavigate }: { onNavigate?: () => void }) {
  const { t } = useLanguage();
  const { items, remove, clear } = useChatHistory();
  const { setSettingsOpen } = useLayout();
  const { user } = useAuth();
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
          className="w-full justify-start !bg-[#1c7f86] !text-white hover:!bg-[#176a70]"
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
            className="h-9 w-full rounded-lg border border-transparent bg-surface-2 pr-8 pl-9 text-sm outline-none placeholder:text-subtle focus:border-line-strong focus:bg-surface [&::-webkit-search-cancel-button]:hidden"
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
        <NavLink
          to="/monitoring"
          onClick={onNavigate}
          className={({ isActive }) =>
            cn(
              'flex h-9 items-center gap-2.5 rounded-lg px-3 text-sm transition-colors',
              isActive ? 'bg-surface-2 font-medium text-ink' : 'text-muted hover:bg-surface-2/70 hover:text-ink',
            )
          }
        >
          <LineChart size={16} aria-hidden />
          {t.nav.monitoring}
        </NavLink>
      </div>

      <nav aria-label={t.nav.history} className="scroll-thin min-h-0 flex-1 overflow-y-auto px-2 pb-2">
        {items.length === 0 ? (
          <div className="mx-2 mt-6 flex flex-col items-center gap-2 rounded-xl border border-dashed border-line-strong px-4 py-6 text-center">
            <MessageSquareText size={20} className="text-subtle" aria-hidden />
            <p className="text-[13px] text-muted">{t.nav.noHistory}</p>
          </div>
        ) : total === 0 ? (
          <p className="px-3 py-6 text-center text-[13px] text-muted">{t.nav.noResults}</p>
        ) : (
          (['today', 'yesterday', 'earlier'] as const).map(
            (key) =>
              groups[key].length > 0 && (
                <div key={key} className="mb-3">
                  <h3 className="px-3 pt-2 pb-1 text-[11px] font-semibold tracking-wide text-subtle uppercase">{t.nav[key]}</h3>
                  <ul>
                    <AnimatePresence initial={false}>
                      {groups[key].map((item) => (
                        <motion.li
                          key={item.id}
                          layout
                          initial={{ opacity: 0, height: 0 }}
                          animate={{ opacity: 1, height: 'auto' }}
                          exit={{ opacity: 0, height: 0 }}
                          transition={{ duration: 0.18 }}
                          className="group relative"
                        >
                          <NavLink
                            to={item.stage === 'done' ? `/p/${item.id}/report` : item.stage === 'analyzing_market' ? `/p/${item.id}/market` : `/p/${item.id}`}
                            end
                            onClick={onNavigate}
                            className={({ isActive }) =>
                              cn(
                                'flex h-10 items-center gap-2.5 rounded-lg pr-10 pl-3 text-sm transition-colors',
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
                        </motion.li>
                      ))}
                    </AnimatePresence>
                  </ul>
                </div>
              ),
          )
        )}
      </nav>

      <div className="flex items-center gap-1 border-t border-line p-2 pb-[calc(env(safe-area-inset-bottom)+0.5rem)]">
        {/* Profile + settings (FRONTEND_GUIDE §3.9): sign-out lives in the settings sheet. */}
        <button
          type="button"
          title={t.nav.settings}
          onClick={() => {
            onNavigate?.(); // close the mobile drawer so the settings sheet is not stacked on it
            setSettingsOpen(true);
          }}
          className="flex min-w-0 flex-1 items-center gap-2.5 rounded-lg px-2 py-1.5 text-left transition-colors hover:bg-surface-2"
        >
          <UserAvatar size={30} />
          <span className="min-w-0 flex-1">
            <span className="block truncate text-[13px] font-medium">{user?.name ?? t.nav.settings}</span>
            <span className="block truncate text-[11.5px] text-muted">{user?.email}</span>
          </span>
          <Settings size={15} className="shrink-0 text-subtle" aria-hidden />
        </button>
        {items.length > 0 && (
          <IconButton label={t.nav.clearAll} size="sm" onClick={clearAll} className="hover:text-danger">
            <Trash2 size={15} />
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
      <IconButton label={t.nav.newChat} onClick={() => navigate('/')} className="!bg-[#1c7f86] !text-white hover:!bg-[#176a70]">
        <Plus size={18} />
      </IconButton>
      <IconButton label={t.nav.search} onClick={onExpand}>
        <Search size={18} />
      </IconButton>
      <IconButton label={t.nav.monitoring} onClick={() => navigate('/monitoring')}>
        <LineChart size={18} />
      </IconButton>
      <div className="mt-auto border-t border-line pt-2 pb-[env(safe-area-inset-bottom)]">
        <IconButton label={t.nav.settings} onClick={() => setSettingsOpen(true)}>
          <UserAvatar size={28} />
        </IconButton>
      </div>
    </div>
  );
}
