import { useRef, useState } from 'react';
import { AnimatePresence, motion } from 'framer-motion';
import { Check, ChevronDown, Loader2, Paperclip, Pencil, Plus, Sparkles, Trash2, X } from 'lucide-react';
import type { Cost } from '@/api/types';
import { useLanguage } from '@/contexts/LanguageContext';
import type { ProductChat } from '@/hooks/useProductChat';
import { cn } from '@/utils/cn';
import { costRate, groupDigits } from '@/utils/format';
import { Button, IconButton } from '../ui/Button';
import { CostForm } from './CostForm';
import { UnitCostCard } from './UnitCostCard';

function CostRow({ cost, unit, chat }: { cost: Cost; unit: string; chat: ProductChat }) {
  const { t } = useLanguage();
  const [editing, setEditing] = useState(false);
  const [amount, setAmount] = useState(cost.amount);
  const [busy, setBusy] = useState(false);

  const save = async () => {
    if (amount === cost.amount) return setEditing(false);
    setBusy(true);
    try {
      await chat.updateCost(cost.id, { amount });
      setEditing(false);
    } catch {
      /* toast shown */
    } finally {
      setBusy(false);
    }
  };

  return (
    <motion.li
      layout
      initial={{ opacity: 0, x: 8 }}
      animate={{ opacity: 1, x: 0 }}
      exit={{ opacity: 0, height: 0, marginTop: 0 }}
      transition={{ duration: 0.2 }}
      className="group rounded-xl px-3 py-2.5 transition-colors hover:bg-surface-2"
    >
      <div className="flex items-start justify-between gap-2">
        <div className="min-w-0">
          <p className="truncate text-sm font-medium">{cost.name}</p>
          {!editing && <p className="mt-0.5 text-[13px] text-muted num">{costRate(cost, unit, t)}</p>}
        </div>
        {!editing && (
          <div className="-mr-1 flex shrink-0 opacity-100 transition-opacity lg:opacity-0 lg:group-hover:opacity-100 lg:focus-within:opacity-100">
            <IconButton
              label={t.common.edit}
              size="sm"
              onClick={() => {
                setAmount(cost.amount);
                setEditing(true);
              }}
            >
              <Pencil size={14} />
            </IconButton>
            <IconButton label={t.common.delete} size="sm" className="hover:text-danger" onClick={() => chat.deleteCost(cost.id)}>
              <Trash2 size={14} />
            </IconButton>
          </div>
        )}
      </div>
      {editing && (
        <form
          className="mt-2 flex items-center gap-1.5"
          onSubmit={(e) => {
            e.preventDefault();
            save();
          }}
        >
          <input
            autoFocus
            inputMode="numeric"
            aria-label={t.costs.amount}
            value={groupDigits(amount)}
            onChange={(e) => setAmount(Number(e.target.value.replace(/\D/g, '')) || 0)}
            onKeyDown={(e) => e.key === 'Escape' && setEditing(false)}
            className="h-9 min-w-0 flex-1 rounded-lg border border-line-strong bg-surface px-2.5 text-sm num outline-none focus:border-brand focus:ring-4 focus:ring-brand/12"
          />
          <IconButton label={t.common.save} size="sm" type="submit" disabled={busy} className="text-brand-text">
            {busy ? <Loader2 size={15} className="animate-spin" /> : <Check size={16} />}
          </IconButton>
          <IconButton label={t.common.cancel} size="sm" onClick={() => setEditing(false)}>
            <X size={15} />
          </IconButton>
        </form>
      )}
    </motion.li>
  );
}

function RatesEditor({ chat }: { chat: ProductChat }) {
  const { t } = useLanguage();
  const [open, setOpen] = useState(false);
  const rates = chat.product?.rates;
  const [draft, setDraft] = useState(rates);
  const [saving, setSaving] = useState(false);
  if (!rates || !draft) return null;

  const fields = [
    ['taxPercent', t.costs.tax],
    ['commissionPercent', t.costs.commission],
    ['defectPercent', t.costs.defect],
  ] as const;

  const save = async () => {
    setSaving(true);
    try {
      await chat.updateRates(draft);
    } catch {
      setDraft(rates);
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="rounded-xl border border-line">
      <button
        type="button"
        aria-expanded={open}
        onClick={() => {
          setDraft(rates);
          setOpen((v) => !v);
        }}
        className="flex w-full items-center justify-between px-3 py-2.5 text-[13px] font-medium text-muted hover:text-ink"
      >
        <span>
          {t.costs.rates}
          <span className="ml-2 text-subtle num">
            {rates.taxPercent}% · {rates.commissionPercent}% · {rates.defectPercent}%
          </span>
        </span>
        <ChevronDown size={16} className={cn('transition-transform', open && 'rotate-180')} aria-hidden />
      </button>
      <AnimatePresence initial={false}>
        {open && (
          <motion.div initial={{ height: 0 }} animate={{ height: 'auto' }} exit={{ height: 0 }} className="overflow-hidden">
            <div className="space-y-2 px-3 pb-3">
              {fields.map(([key, label]) => (
                <label key={key} className="flex items-center justify-between gap-3 text-[13px]">
                  <span className="text-muted">{label}</span>
                  <input
                    type="number"
                    min={0}
                    max={99}
                    step={0.5}
                    inputMode="decimal"
                    value={draft[key]}
                    onChange={(e) => setDraft({ ...draft, [key]: Math.max(0, Number(e.target.value) || 0) })}
                    className="h-8 w-20 rounded-lg border border-line-strong bg-surface px-2 text-right text-sm num outline-none focus:border-brand"
                  />
                </label>
              ))}
              <Button size="sm" variant="secondary" className="w-full" loading={saving} onClick={save}>
                {t.common.save}
              </Button>
            </div>
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
}

export function MarketButton({ chat, className }: { chat: ProductChat; className?: string }) {
  const { t } = useLanguage();
  const ready = chat.product?.stage === 'ready_for_market';
  const enabled = chat.costs.confirmed.length > 0;
  return (
    <div className={className}>
      <Button
        size="lg"
        className={cn('w-full border-transparent !bg-[#1c7f86] !text-white hover:!bg-[#176a70]', ready && 'shadow-[0_8px_24px_-8px_#1c7f86]')}
        disabled={!enabled || chat.streaming}
        loading={chat.startingMarket}
        icon={<Sparkles size={17} />}
        onClick={chat.startMarket}
      >
        {t.market.analyze}
      </Button>
      <p className="mt-1.5 text-center text-xs text-muted">{!enabled ? t.market.needCost : ready ? t.market.readyHint : ''}</p>
    </div>
  );
}

/** Right panel on wide screens, bottom sheet content on phones (FRONTEND_GUIDE §6.3, §11). */
export function CostPanel({ chat, unit }: { chat: ProductChat; unit: string }) {
  const { t } = useLanguage();
  const [formOpen, setFormOpen] = useState(false);
  const fileInput = useRef<HTMLInputElement>(null);
  const job = chat.uploadJob;

  return (
    <div className="space-y-5">
      <UnitCostCard calculation={chat.calculation} unit={unit} />

      <section aria-labelledby="costs-title">
        <div className="mb-1 flex items-center justify-between">
          <h2 id="costs-title" className="text-xs font-semibold tracking-wide text-subtle uppercase">
            {t.costs.title} <span className="ml-1 text-muted num">{chat.costs.confirmed.length || ''}</span>
          </h2>
        </div>
        {chat.costs.confirmed.length === 0 ? (
          <p className="rounded-xl border border-dashed border-line-strong px-4 py-5 text-center text-[13px] text-muted">{t.costs.empty}</p>
        ) : (
          <ul className="-mx-3">
            <AnimatePresence initial={false}>
              {chat.costs.confirmed.map((cost) => (
                <CostRow key={cost.id} cost={cost} unit={unit} chat={chat} />
              ))}
            </AnimatePresence>
          </ul>
        )}

        <div className="mt-2 grid grid-cols-2 gap-2">
          <Button variant="secondary" size="sm" icon={<Plus size={15} />} onClick={() => setFormOpen(true)}>
            {t.costs.add}
          </Button>
          <Button
            variant="secondary"
            size="sm"
            icon={<Paperclip size={15} />}
            loading={!!job}
            onClick={() => fileInput.current?.click()}
            title={t.costs.uploadHint}
          >
            {t.costs.upload}
          </Button>
          <input
            ref={fileInput}
            type="file"
            hidden
            accept=".xlsx,.csv,.pdf,.jpg,.jpeg,.png"
            onChange={(e) => {
              const file = e.target.files?.[0];
              e.target.value = '';
              if (file) chat.upload(file);
            }}
          />
        </div>
        {job && (
          <div className="mt-3" role="status">
            <div className="mb-1 flex justify-between text-xs text-muted">
              <span>{job.step || t.costs.uploading}</span>
              <span className="num">{job.progress}%</span>
            </div>
            <div className="h-1.5 overflow-hidden rounded-full bg-surface-3">
              <motion.div className="h-full bg-brand" animate={{ width: `${job.progress}%` }} />
            </div>
          </div>
        )}
      </section>

      {chat.costs.missingCategories.length > 0 && (
        <section>
          <h2 className="mb-2 text-xs font-semibold tracking-wide text-subtle uppercase">{t.costs.missing}</h2>
          <ul className="flex flex-wrap gap-1.5">
            {chat.costs.missingCategories.map((category) => (
              <li key={category}>
                <button
                  type="button"
                  onClick={() => chat.skipCategory(category)}
                  title={t.costs.skip}
                  className="group/chip flex h-8 items-center gap-1.5 rounded-full border border-line-strong px-3 text-xs text-muted transition-colors hover:border-danger/40 hover:text-danger"
                >
                  {t.categories[category]}
                  <X size={12} className="opacity-50 group-hover/chip:opacity-100" aria-hidden />
                  <span className="sr-only">— {t.costs.skip}</span>
                </button>
              </li>
            ))}
          </ul>
          <p className="mt-1.5 text-xs text-subtle">✕ = {t.costs.skip}</p>
        </section>
      )}

      <RatesEditor key={chat.product?.id} chat={chat} />

      <CostForm open={formOpen} unit={unit} onClose={() => setFormOpen(false)} onSubmit={chat.addCost} />
    </div>
  );
}
