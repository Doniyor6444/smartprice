/** Users, organizations (monopoly decisions) and the dominant-entity registry (ADMIN_API §2–4). */
import { useCallback, useState } from 'react';
import { AnimatePresence, motion } from 'framer-motion';
import { Ban, Check, ShieldCheck, X } from 'lucide-react';
import { adminApi, type AdminOrganization, type AdminUser } from '@/api/admin';
import { ApiFailure, type AccountType, type MonopolyStatus } from '@/api';
import { Button } from '@/components/ui/Button';
import { Segmented } from '@/components/ui/Controls';
import { inputClass } from '@/components/ui/Controls';
import { useLanguage } from '@/contexts/LanguageContext';
import { useToast } from '@/contexts/ToastContext';
import { useQuery } from '@/hooks/useQuery';
import { cn } from '@/utils/cn';
import { DataTable, dateTime, EmptyState, ErrorState, PageHead, Pager, Panel, SearchBox, StatusPill, TableSkeleton } from './ui';

const PAGE_SIZE = 20;

/** Shared confirm sheet; `children` holds extra inputs (e.g. the decision note). */
function ConfirmDialog({ open, title, text, confirmLabel, danger, busy, onConfirm, onClose, children }: {
  open: boolean; title: string; text: string; confirmLabel: string; danger?: boolean; busy?: boolean;
  onConfirm: () => void; onClose: () => void; children?: React.ReactNode;
}) {
  const { t } = useLanguage();
  return (
    <AnimatePresence>
      {open && (
        <motion.div className="fixed inset-0 z-50 flex items-end justify-center bg-black/40 p-4 backdrop-blur-sm sm:items-center" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} onClick={onClose}>
          <motion.div
            role="dialog"
            aria-modal
            aria-label={title}
            initial={{ y: 20, opacity: 0 }}
            animate={{ y: 0, opacity: 1 }}
            exit={{ y: 20, opacity: 0 }}
            onClick={(e) => e.stopPropagation()}
            onKeyDown={(e) => e.key === 'Escape' && onClose()}
            className="w-full max-w-md rounded-2xl border border-line bg-surface p-5 shadow-pop"
          >
            <h2 className="text-lg font-semibold">{title}</h2>
            <p className="mt-1.5 text-sm text-muted">{text}</p>
            {children}
            <div className="mt-5 flex justify-end gap-2">
              <Button variant="ghost" onClick={onClose} disabled={busy}>
                {t.common.cancel}
              </Button>
              <Button
                loading={busy}
                onClick={onConfirm}
                autoFocus
                className={danger ? '!bg-danger !text-white hover:!opacity-90' : '!bg-[#1c7f86] !text-white hover:!bg-[#176a70]'}
              >
                {confirmLabel}
              </Button>
            </div>
          </motion.div>
        </motion.div>
      )}
    </AnimatePresence>
  );
}

const errorText = (e: unknown, fallback: string) => (e instanceof ApiFailure ? e.message : fallback);

// ---------------------------------------------------------------- users
export function AdminUsers() {
  const { t } = useLanguage();
  const notify = useToast();
  const [q, setQ] = useState('');
  const [type, setType] = useState<'all' | AccountType>('all');
  const [page, setPage] = useState(1);
  const [target, setTarget] = useState<AdminUser | null>(null);
  const [busy, setBusy] = useState(false);
  const params = { q: q || undefined, accountType: type === 'all' ? undefined : type, page, pageSize: PAGE_SIZE };
  const list = useQuery(JSON.stringify(params), () => adminApi.users(params));
  const onSearch = useCallback((v: string) => (setQ(v), setPage(1)), []);

  const toggle = async () => {
    if (!target) return;
    setBusy(true);
    try {
      await adminApi.setBlocked(target.id, !target.blocked);
      notify(target.blocked ? t.admin.users.unblockedToast : t.admin.users.blockedToast, 'success');
      setTarget(null);
      list.reload();
    } catch (e) {
      notify(errorText(e, t.toast.error), 'error');
    } finally {
      setBusy(false);
    }
  };

  return (
    <>
      <PageHead title={t.admin.users.title} />
      <Panel
        title={list.data ? `${list.data.total}` : undefined}
        action={
          <div className="flex w-full flex-wrap items-center gap-2 sm:w-auto">
            <Segmented<'all' | AccountType>
              label={t.admin.users.type}
              value={type}
              onChange={(v) => (setType(v), setPage(1))}
              options={[
                { value: 'all', label: t.admin.all },
                { value: 'entrepreneur', label: t.auth.entrepreneur },
                { value: 'legal_entity', label: t.auth.legalEntity },
              ]}
            />
            <SearchBox value={q} onChange={onSearch} placeholder={t.admin.searchUsers} />
          </div>
        }
      >
        {list.error && !list.data ? (
          <ErrorState error={list.error} onRetry={list.reload} />
        ) : !list.data ? (
          <TableSkeleton />
        ) : list.data.items.length === 0 ? (
          <EmptyState text={t.admin.empty} />
        ) : (
          <>
            <DataTable
              dim={list.loading}
              head={
                <tr>
                  <th>{t.admin.users.name}</th>
                  <th>{t.admin.users.type}</th>
                  <th>{t.admin.users.org}</th>
                  <th>{t.admin.users.monopoly}</th>
                  <th className="text-right">{t.admin.users.products}</th>
                  <th>{t.admin.users.lastLogin}</th>
                  <th>{t.admin.users.status}</th>
                  <th className="text-right">{t.admin.users.action}</th>
                </tr>
              }
            >
              {list.data.items.map((u) => (
                <tr key={u.id} className={cn(u.blocked && 'bg-danger-soft/40')}>
                  <td>
                    <p className="font-medium">
                      {u.name}
                      {u.role === 'admin' && <ShieldCheck size={13} className="ml-1 inline text-[#1c7f86]" aria-label={t.admin.users.admin} />}
                    </p>
                    <p className="text-xs text-muted">{u.email}</p>
                  </td>
                  <td className="whitespace-nowrap">{u.accountType === 'entrepreneur' ? t.auth.entrepreneur : u.accountType === 'legal_entity' ? t.auth.legalEntity : <span className="text-subtle">{t.admin.users.notChosen}</span>}</td>
                  <td>
                    {u.organization ? (
                      <>
                        <p>{u.organization.name}</p>
                        <p className="text-xs text-muted num">{u.organization.stir}</p>
                      </>
                    ) : (
                      '—'
                    )}
                  </td>
                  <td>{u.organization ? <StatusPill status={u.organization.monopolyStatus} /> : '—'}</td>
                  <td className="text-right num">{u.productCount}</td>
                  <td className="whitespace-nowrap text-muted">{dateTime(u.lastLoginAt)}</td>
                  <td>
                    <span className={cn('inline-flex rounded-full px-2 py-0.5 text-[11.5px] font-semibold', u.blocked ? 'bg-danger-soft text-danger' : 'bg-[#1c7f86]/12 text-[#1c7f86] dark:text-[#5fd3da]')}>
                      {u.blocked ? t.admin.users.blockedState : t.admin.users.active}
                    </span>
                  </td>
                  <td className="text-right">
                    {u.role !== 'admin' && (
                      <Button variant="outline" size="sm" icon={u.blocked ? <Check size={13} /> : <Ban size={13} />} onClick={() => setTarget(u)} className={cn(!u.blocked && 'hover:!text-danger')}>
                        {u.blocked ? t.admin.users.unblock : t.admin.users.block}
                      </Button>
                    )}
                  </td>
                </tr>
              ))}
            </DataTable>
            <Pager page={page} pageSize={PAGE_SIZE} total={list.data.total} onPage={setPage} />
          </>
        )}
      </Panel>
      <ConfirmDialog
        open={!!target}
        busy={busy}
        danger={!target?.blocked}
        title={target?.blocked ? t.admin.users.unblock : t.admin.users.block}
        text={target ? (target.blocked ? t.admin.users.unblockConfirm(target.name) : t.admin.users.blockConfirm(target.name)) : ''}
        confirmLabel={target?.blocked ? t.admin.users.unblock : t.admin.users.block}
        onConfirm={toggle}
        onClose={() => !busy && setTarget(null)}
      />
    </>
  );
}

// ---------------------------------------------------------------- organizations
type OrgTab = MonopolyStatus | 'all';

export function AdminOrganizations() {
  const { t } = useLanguage();
  const notify = useToast();
  const [tab, setTab] = useState<OrgTab>('pending');
  const [q, setQ] = useState('');
  const [page, setPage] = useState(1);
  const [decision, setDecision] = useState<{ org: AdminOrganization; kind: 'confirm' | 'reject' } | null>(null);
  const [note, setNote] = useState('');
  const [busy, setBusy] = useState(false);
  const params = { monopolyStatus: tab === 'all' ? undefined : tab, q: q || undefined, page, pageSize: PAGE_SIZE };
  const list = useQuery(JSON.stringify(params), () => adminApi.organizations(params));
  const registry = useQuery('registry', () => adminApi.dominantEntities());
  const byStir = new Map((registry.data?.items ?? []).map((e) => [e.stir, e]));
  const onSearch = useCallback((v: string) => (setQ(v), setPage(1)), []);

  const decide = async () => {
    if (!decision) return;
    setBusy(true);
    try {
      await adminApi.decide(decision.org.id, decision.kind, note.trim() || undefined);
      notify(decision.kind === 'confirm' ? t.admin.orgs.confirmed : t.admin.orgs.rejected, 'success');
      setDecision(null);
      setNote('');
      list.reload();
    } catch (e) {
      notify(errorText(e, t.toast.error), 'error');
    } finally {
      setBusy(false);
    }
  };

  const tabs: OrgTab[] = ['pending', 'confirmed', 'rejected', 'none', 'all'];
  return (
    <>
      <PageHead title={t.admin.orgs.title} />
      <Panel
        action={
          <div className="flex w-full flex-wrap items-center justify-between gap-2">
            <div className="no-scrollbar -mx-1 flex gap-1 overflow-x-auto px-1" role="tablist">
              {tabs.map((k) => (
                <button
                  key={k}
                  role="tab"
                  aria-selected={tab === k}
                  onClick={() => (setTab(k), setPage(1))}
                  className={cn('h-8 shrink-0 rounded-lg px-3 text-[13px] font-medium transition-colors', tab === k ? 'bg-[#1c7f86] text-white' : 'text-muted hover:bg-surface-2 hover:text-ink')}
                >
                  {t.admin.orgs.tabs[k]}
                </button>
              ))}
            </div>
            <SearchBox value={q} onChange={onSearch} placeholder={t.admin.searchOrgs} />
          </div>
        }
      >
        {list.error && !list.data ? (
          <ErrorState error={list.error} onRetry={list.reload} />
        ) : !list.data ? (
          <TableSkeleton />
        ) : list.data.items.length === 0 ? (
          <EmptyState text={t.admin.empty} />
        ) : (
          <>
            <DataTable
              dim={list.loading}
              head={
                <tr>
                  <th>{t.admin.orgs.name}</th>
                  <th>{t.admin.orgs.owner}</th>
                  <th>{t.admin.orgs.registry}</th>
                  <th>{t.admin.users.monopoly}</th>
                  <th>{t.admin.orgs.reviewed}</th>
                  <th className="text-right">{t.admin.users.action}</th>
                </tr>
              }
            >
              {list.data.items.map((o) => {
                const entry = byStir.get(o.stir);
                return (
                  <tr key={o.id}>
                    <td>
                      <p className="font-medium">{o.name}</p>
                      <p className="text-xs text-muted">
                        <span className="num">{o.stir}</span>
                        {o.region && ` · ${o.region}`}
                        {o.activity && ` · ${o.activity}`}
                      </p>
                    </td>
                    <td>
                      <p>{o.owner.name}</p>
                      <p className="text-xs text-muted">{o.owner.email}</p>
                    </td>
                    <td>
                      {entry ? (
                        <div title={t.admin.orgs.compare}>
                          <p className="font-medium">{entry.name}</p>
                          <p className="text-xs text-muted">
                            {entry.market} · {entry.region}
                          </p>
                        </div>
                      ) : (
                        <span className="text-subtle">{t.admin.orgs.notInRegistry}</span>
                      )}
                    </td>
                    <td>
                      <StatusPill status={o.monopolyStatus} />
                    </td>
                    <td className="text-xs text-muted">
                      {o.reviewedAt ? (
                        <>
                          <p>{dateTime(o.reviewedAt)}</p>
                          {o.reviewNote && <p className="max-w-[220px] truncate" title={o.reviewNote}>“{o.reviewNote}”</p>}
                        </>
                      ) : (
                        '—'
                      )}
                    </td>
                    <td>
                      <div className="flex justify-end gap-1.5">
                        {o.monopolyStatus !== 'confirmed' && (
                          <Button size="sm" icon={<Check size={13} />} onClick={() => setDecision({ org: o, kind: 'confirm' })} className="!bg-[#1c7f86] !text-white hover:!bg-[#176a70]">
                            <span className="max-xl:sr-only">{t.admin.orgs.confirm}</span>
                          </Button>
                        )}
                        {o.monopolyStatus !== 'rejected' && (
                          <Button variant="outline" size="sm" icon={<X size={13} />} onClick={() => setDecision({ org: o, kind: 'reject' })} className="hover:!text-danger">
                            {t.admin.orgs.reject}
                          </Button>
                        )}
                      </div>
                    </td>
                  </tr>
                );
              })}
            </DataTable>
            <Pager page={page} pageSize={PAGE_SIZE} total={list.data.total} onPage={setPage} />
          </>
        )}
      </Panel>
      <ConfirmDialog
        open={!!decision}
        busy={busy}
        danger={decision?.kind === 'reject'}
        title={decision ? t.admin.orgs.decisionTitle(decision.org.name) : ''}
        text={t.admin.orgs.decisionWarn}
        confirmLabel={decision?.kind === 'confirm' ? t.admin.orgs.confirm : t.admin.orgs.reject}
        onConfirm={decide}
        onClose={() => !busy && setDecision(null)}
      >
        <label className="mt-4 block text-[13px] font-medium">
          {t.admin.orgs.note}
          <input className={cn(inputClass, 'mt-1.5')} value={note} maxLength={500} onChange={(e) => setNote(e.target.value)} placeholder={t.admin.orgs.notePh} />
        </label>
      </ConfirmDialog>
    </>
  );
}

// ---------------------------------------------------------------- registry
export function AdminRegistry() {
  const { t } = useLanguage();
  const [q, setQ] = useState('');
  const list = useQuery('registry', () => adminApi.dominantEntities());
  const needle = q.toLowerCase();
  const items = (list.data?.items ?? []).filter((e) => !needle || e.name.toLowerCase().includes(needle) || e.stir.includes(needle));
  return (
    <>
      <PageHead title={t.admin.registry.title} sub={t.admin.registry.sub} />
      <Panel title={list.data ? `${items.length}` : undefined} action={<SearchBox value={q} onChange={setQ} placeholder={t.admin.searchOrgs} />}>
        {list.error && !list.data ? (
          <ErrorState error={list.error} onRetry={list.reload} />
        ) : !list.data ? (
          <TableSkeleton />
        ) : items.length === 0 ? (
          <EmptyState text={t.admin.empty} />
        ) : (
          <DataTable
            head={
              <tr>
                <th>{t.admin.registry.stir}</th>
                <th>{t.admin.registry.name}</th>
                <th>{t.admin.registry.market}</th>
                <th>{t.admin.registry.region}</th>
                <th>{t.admin.registry.source}</th>
              </tr>
            }
          >
            {items.map((e) => (
              <tr key={e.stir}>
                <td className="num">{e.stir}</td>
                <td className="font-medium">{e.name}</td>
                <td>{e.market}</td>
                <td>{e.region}</td>
                <td className="text-muted">{e.source}</td>
              </tr>
            ))}
          </DataTable>
        )}
      </Panel>
    </>
  );
}
