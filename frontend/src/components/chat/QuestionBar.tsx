/**
 * Mandatory-question progress and the activity type (FRONTEND_API "Mahsulot turi va savollar"):
 * "3 / 8 savol · Hozir: Qadoq" and a chip that lets the user correct the detected type.
 */
import { useEffect, useRef, useState } from 'react';
import { AnimatePresence, motion } from 'framer-motion';
import { Check, ChevronDown, CircleCheck, Tag } from 'lucide-react';
import { useLanguage } from '@/contexts/LanguageContext';
import type { ProductChat } from '@/hooks/useProductChat';
import { cn } from '@/utils/cn';

export function QuestionBar({ chat }: { chat: ProductChat }) {
  const { t } = useLanguage();
  const { questions, product } = chat;
  const [open, setOpen] = useState(false);
  const box = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!open) return;
    chat.loadTemplates();
    const onDown = (e: MouseEvent) => !box.current?.contains(e.target as Node) && setOpen(false);
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && setOpen(false);
    document.addEventListener('mousedown', onDown);
    document.addEventListener('keydown', onKey);
    return () => {
      document.removeEventListener('mousedown', onDown);
      document.removeEventListener('keydown', onKey);
    };
  }, [open, chat]);

  if (!questions || !product || product.stage === 'analyzing_market' || product.stage === 'done') return null;
  const percent = questions.total ? Math.round((questions.answered / questions.total) * 100) : 0;
  const templateName = questions.template?.name ?? t.chat.templateNone;

  return (
    <div className="mt-2 flex flex-wrap items-center gap-x-3 gap-y-1.5 text-xs">
      {questions.total > 0 && (
        <div className="flex min-w-0 flex-1 items-center gap-2" aria-live="polite">
          <div
            className="h-1 w-16 shrink-0 overflow-hidden rounded-full bg-surface-3"
            role="progressbar"
            aria-valuenow={questions.answered}
            aria-valuemin={0}
            aria-valuemax={questions.total}
            aria-label={t.chat.questions(questions.answered, questions.total)}
          >
            <motion.div className="h-full rounded-full bg-[#1c7f86]" initial={false} animate={{ width: `${percent}%` }} transition={{ duration: 0.5 }} />
          </div>
          <span className="shrink-0 font-medium text-muted num">{t.chat.questions(questions.answered, questions.total)}</span>
          {questions.current ? (
            <span className="min-w-0 truncate text-subtle">
              · {t.chat.current}: <span className="font-medium text-ink">{questions.current.name}</span>
            </span>
          ) : (
            <span className="flex items-center gap-1 text-brand-text">
              <CircleCheck size={13} aria-hidden />
              {t.chat.questionsDone}
            </span>
          )}
        </div>
      )}

      <div ref={box} className="relative">
        <button
          type="button"
          onClick={() => setOpen((v) => !v)}
          aria-haspopup="listbox"
          aria-expanded={open}
          title={t.chat.templateChange}
          className="flex h-6 items-center gap-1 rounded-full border border-line-strong bg-surface px-2 text-muted transition-colors hover:text-ink"
        >
          <Tag size={12} aria-hidden />
          <span className="max-w-[160px] truncate">{templateName}</span>
          <ChevronDown size={12} aria-hidden />
        </button>
        <AnimatePresence>
          {open && (
            <motion.div
              initial={{ opacity: 0, y: -4 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: -4 }}
              transition={{ duration: 0.15 }}
              className="absolute top-8 right-0 z-30 w-72 rounded-xl border border-line bg-surface p-1.5 shadow-pop"
            >
              <p className="px-2 pt-1 pb-2 text-[11.5px] leading-snug text-muted">{t.chat.templateHint}</p>
              <ul role="listbox" aria-label={t.chat.template} className="scroll-thin max-h-64 overflow-y-auto">
                {chat.templates.length === 0 && <li className="px-2 py-2 text-muted">{t.common.loading}</li>}
                {chat.templates.map((tpl) => {
                  const active = tpl.id === (product.costTemplate ?? questions.template?.id);
                  return (
                    <li key={tpl.id}>
                      <button
                        type="button"
                        role="option"
                        aria-selected={active}
                        disabled={chat.streaming}
                        onClick={() => {
                          setOpen(false);
                          if (!active) chat.setTemplate(tpl.id);
                        }}
                        className={cn('flex w-full items-center justify-between gap-2 rounded-lg px-2 py-1.5 text-left text-[13px] hover:bg-surface-2', active && 'font-semibold')}
                      >
                        <span className="truncate">{tpl.name}</span>
                        {active && <Check size={14} className="shrink-0 text-brand-text" aria-hidden />}
                      </button>
                    </li>
                  );
                })}
              </ul>
            </motion.div>
          )}
        </AnimatePresence>
      </div>
    </div>
  );
}
