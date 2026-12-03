/**
 * Account type step (FRONTEND_API "POST /me/onboarding", FRONTEND_GUIDE §3.2):
 * two cards — sole entrepreneur or legal entity; a legal entity also gives its name and 9-digit STIR.
 */
import { AnimatePresence, motion } from 'framer-motion';
import { Building2, Check, UserRound } from 'lucide-react';
import type { AccountType, OnboardingInput } from '@/api';
import { useLanguage } from '@/contexts/LanguageContext';
import { cn } from '@/utils/cn';
import { Field, inputClass } from '../ui/Controls';

export interface AccountDraft {
  type: AccountType;
  name: string;
  stir: string;
  region: string;
  activity: string;
}
export const EMPTY_DRAFT: AccountDraft = { type: 'entrepreneur', name: '', stir: '', region: '', activity: '' };

export type DraftErrors = Partial<Record<'name' | 'stir', string>>;

/** Spaces and dashes are allowed while typing ("200 000 015"); the backend gets digits only. */
const stirDigits = (value: string) => value.replace(/[\s-]/g, '');

export function validateDraft(draft: AccountDraft, t: ReturnType<typeof useLanguage>['t']): { input?: OnboardingInput; errors: DraftErrors } {
  if (draft.type === 'entrepreneur') return { input: { accountType: 'entrepreneur' }, errors: {} };
  const errors: DraftErrors = {};
  if (draft.name.trim().length < 2) errors.name = t.auth.orgNameRequired;
  if (!/^\d{9}$/.test(stirDigits(draft.stir))) errors.stir = t.auth.stirInvalid;
  if (errors.name || errors.stir) return { errors };
  return {
    errors,
    input: {
      accountType: 'legal_entity',
      organization: {
        name: draft.name.trim(),
        stir: stirDigits(draft.stir),
        ...(draft.region.trim() ? { region: draft.region.trim() } : {}),
        ...(draft.activity.trim() ? { activity: draft.activity.trim() } : {}),
      },
    },
  };
}

export function AccountTypeForm({ draft, onChange, errors }: { draft: AccountDraft; onChange: (d: AccountDraft) => void; errors: DraftErrors }) {
  const { t } = useLanguage();
  const set = (patch: Partial<AccountDraft>) => onChange({ ...draft, ...patch });

  const cards: { type: AccountType; title: string; text: string; Icon: typeof UserRound }[] = [
    { type: 'entrepreneur', title: t.auth.entrepreneur, text: t.auth.entrepreneurText, Icon: UserRound },
    { type: 'legal_entity', title: t.auth.legalEntity, text: t.auth.legalEntityText, Icon: Building2 },
  ];

  return (
    <div className="space-y-3">
      <div role="radiogroup" aria-label={t.auth.onboardingTitle} className="grid grid-cols-2 gap-2.5">
        {cards.map(({ type, title, text, Icon }) => {
          const active = draft.type === type;
          return (
            <button
              key={type}
              type="button"
              role="radio"
              aria-checked={active}
              onClick={() => set({ type })}
              className={cn(
                'relative flex flex-col items-start gap-1.5 rounded-2xl border p-3 text-left transition-[border-color,background-color,box-shadow]',
                active ? 'border-[#1c7f86] bg-[#1c7f86]/[0.07] shadow-[0_0_0_3px_rgb(28_127_134/0.14)]' : 'border-line-strong hover:border-[#1c7f86]/50',
              )}
            >
              <span className={cn('flex size-8 items-center justify-center rounded-xl', active ? 'bg-[#1c7f86] text-white' : 'bg-surface-2 text-muted')}>
                <Icon size={17} aria-hidden />
              </span>
              <span className="text-[13px] leading-tight font-semibold">{title}</span>
              <span className="text-[11.5px] leading-snug text-muted">{text}</span>
              {active && (
                <span className="absolute top-2.5 right-2.5 flex size-4.5 items-center justify-center rounded-full bg-[#1c7f86] text-white">
                  <Check size={11} strokeWidth={3} aria-hidden />
                </span>
              )}
            </button>
          );
        })}
      </div>

      <AnimatePresence initial={false}>
        {draft.type === 'legal_entity' && (
          <motion.div
            initial={{ opacity: 0, height: 0 }}
            animate={{ opacity: 1, height: 'auto' }}
            exit={{ opacity: 0, height: 0 }}
            transition={{ duration: 0.22 }}
            className="overflow-hidden"
          >
            <div className="grid grid-cols-2 gap-2.5 pt-1">
              <div className="col-span-2">
                <Field label={t.auth.orgName}>
                  <input className={inputClass} value={draft.name} maxLength={160} placeholder={t.auth.orgNamePh} onChange={(e) => set({ name: e.target.value })} aria-invalid={!!errors.name} />
                </Field>
                {errors.name && <p className="mt-1 text-xs text-danger">{errors.name}</p>}
              </div>
              <div className="col-span-2">
                <Field label={t.auth.stir}>
                  <input
                    className={`${inputClass} num`}
                    inputMode="numeric"
                    value={draft.stir}
                    maxLength={13}
                    placeholder={t.auth.stirPh}
                    onChange={(e) => set({ stir: e.target.value.replace(/[^\d\s-]/g, '') })}
                    aria-invalid={!!errors.stir}
                  />
                </Field>
                {errors.stir && <p className="mt-1 text-xs text-danger">{errors.stir}</p>}
              </div>
              <Field label={t.auth.region}>
                <input className={inputClass} value={draft.region} maxLength={80} placeholder={t.auth.regionPh} onChange={(e) => set({ region: e.target.value })} />
              </Field>
              <Field label={t.auth.activity}>
                <input className={inputClass} value={draft.activity} maxLength={120} placeholder={t.auth.activityPh} onChange={(e) => set({ activity: e.target.value })} />
              </Field>
            </div>
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
}
