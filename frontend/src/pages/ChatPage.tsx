import { useCallback, useRef, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import { AnimatePresence, motion } from 'framer-motion';
import { ArrowDown, ChevronUp, FileBarChart2, Loader2, RefreshCw, Sparkles, WalletCards } from 'lucide-react';
import { ChatInput, type ChatInputHandle } from '@/components/chat/ChatInput';
import { MessageBubble } from '@/components/chat/MessageBubble';
import { QuestionBar } from '@/components/chat/QuestionBar';
import { StageProgress } from '@/components/chat/StageProgress';
import { CostPanel, MarketButton } from '@/components/costs/CostPanel';
import { Button } from '@/components/ui/Button';
import { Skeleton } from '@/components/ui/Controls';
import { Dialog } from '@/components/ui/Dialog';
import { useLanguage } from '@/contexts/LanguageContext';
import { useLayout } from '@/contexts/LayoutContext';
import { usePreferences } from '@/contexts/PreferencesContext';
import { useAutoScroll } from '@/hooks/useAutoScroll';
import { useProductChat, type ProductChat } from '@/hooks/useProductChat';
import { groupDigits } from '@/utils/format';

function ChatSkeleton() {
  return (
    <div className="mx-auto w-full max-w-3xl space-y-6 px-4 py-8" aria-hidden>
      <Skeleton className="h-16 w-3/4 rounded-2xl" />
      <Skeleton className="ml-auto h-10 w-1/3 rounded-2xl" />
      <Skeleton className="h-24 w-2/3 rounded-2xl" />
    </div>
  );
}

/** Compact live-cost strip for phones/tablets; opens the cost sheet (FRONTEND_GUIDE §11). */
function LiveCostBar({ chat, onOpen }: { chat: ProductChat; onOpen: () => void }) {
  const { t } = useLanguage();
  return (
    <button
      type="button"
      onClick={onOpen}
      aria-label={t.chat.openCosts}
      className="flex w-full items-center justify-between gap-3 rounded-2xl bg-hero px-4 py-2 text-left text-hero-ink shadow-card transition-transform active:scale-[0.99]"
    >
      <span className="min-w-0">
        <span className="block text-xs text-hero-ink/60">{t.chat.liveCost}</span>
        <span className="block truncate text-xs text-hero-ink/60">{t.chat.costsCount(chat.costs.confirmed.length)}</span>
      </span>
      <span className="flex items-center gap-2">
        <span className="text-xl font-bold tracking-tight num sm:text-[22px]">
          {groupDigits(chat.calculation?.unitCost ?? 0)}
          <span className="ml-1 text-sm font-semibold text-hero-ink/75">{t.meta.currency}</span>
        </span>
        <ChevronUp size={18} className="text-hero-ink/60" aria-hidden />
      </span>
    </button>
  );
}

export function ChatPage() {
  const { id = '' } = useParams();
  const chat = useProductChat(id);
  const { t } = useLanguage();
  const { enterToSend } = usePreferences();
  const { apiMode } = useLayout();
  const [sheetOpen, setSheetOpen] = useState(false);
  const input = useRef<ChatInputHandle>(null);
  const last = chat.messages[chat.messages.length - 1];
  const { ref: scroller, atBottom, scrollToBottom } = useAutoScroll<HTMLDivElement>(
    `${chat.messages.length}:${last?.content.length ?? 0}:${last?.suggestions?.length ?? 0}:${last?.failed ?? ''}`,
  );

  const unit = chat.product?.unit || t.common.unitFallback;
  const stage = chat.product?.stage;
  const onResend = useCallback((messageId: string) => chat.resend(messageId), [chat]);
  const onConfirm = chat.confirmSuggestions;

  if (chat.state === 'error') {
    return (
      <div className="flex flex-1 flex-col items-center justify-center gap-4 p-6 text-center">
        <p className="text-muted">{t.chat.loadError}</p>
        <Button variant="outline" icon={<RefreshCw size={16} />} onClick={chat.reload}>
          {t.common.retry}
        </Button>
      </div>
    );
  }

  return (
    <div className="flex min-h-0 flex-1">
      <section className="flex min-w-0 flex-1 flex-col" aria-label={chat.product?.name}>
        {/* Product bar */}
        <div className="shrink-0 border-b border-line bg-bg/80 px-3 pt-2.5 pb-2.5 backdrop-blur sm:px-6 sm:pt-3 sm:pb-3">
          <div className="mx-auto flex w-full max-w-3xl items-center gap-4">
            <div className="min-w-0 flex-1">
              {chat.product ? (
                <>
                  <h1 className="truncate text-base font-semibold tracking-tight sm:text-[17px]">{chat.product.name}</h1>
                  <StageProgress stage={chat.product.stage} className="mt-1.5 sm:mt-2" />
                  <QuestionBar chat={chat} />
                  <div className="mt-2.5 xl:hidden">
                    <LiveCostBar chat={chat} onOpen={() => setSheetOpen(true)} />
                  </div>
                </>
              ) : (
                <>
                  <Skeleton className="h-5 w-40" />
                  <Skeleton className="mt-3 h-1.5 w-full" />
                </>
              )}
            </div>
          </div>
        </div>

        <div ref={scroller} className="scroll-thin relative min-h-0 flex-1 overflow-y-auto" aria-live="polite" aria-busy={chat.streaming}>
          {chat.state === 'loading' ? (
            <ChatSkeleton />
          ) : (
            <div className="mx-auto w-full max-w-3xl space-y-5 px-4 py-5 sm:px-6 sm:py-8">
              {apiMode === 'demo' && chat.messages.length <= 1 && (
                <p className="rounded-xl bg-warn-bg px-3.5 py-2.5 text-[13px] text-warn-ink">{t.nav.demoHint}</p>
              )}
              {chat.messages.map((message) => (
                <MessageBubble key={message.id} message={message} unit={unit} onResend={onResend} onConfirmSuggestions={onConfirm} />
              ))}
              {(stage === 'analyzing_market' || stage === 'done') && (
                <motion.div initial={{ opacity: 0, y: 6 }} animate={{ opacity: 1, y: 0 }} className="flex justify-center">
                  <Link
                    to={stage === 'done' ? `/p/${id}/report` : `/p/${id}/market`}
                    className="flex items-center gap-2 rounded-full bg-brand-soft px-4 py-2 text-sm font-medium text-brand-text hover:brightness-95"
                  >
                    {stage === 'done' ? <FileBarChart2 size={16} /> : <Loader2 size={16} className="animate-spin" />}
                    {stage === 'done' ? t.market.openReport : t.market.title}
                  </Link>
                </motion.div>
              )}
            </div>
          )}
        </div>

        {/* Composer */}
        <div className="relative shrink-0 px-3 pt-2 pb-[calc(env(safe-area-inset-bottom)+0.75rem)] sm:px-6">
          <AnimatePresence>
            {!atBottom && (
              <motion.button
                type="button"
                initial={{ opacity: 0, y: 6 }}
                animate={{ opacity: 1, y: 0 }}
                exit={{ opacity: 0, y: 6 }}
                onClick={() => scrollToBottom()}
                aria-label={t.chat.scrollDown}
                className="absolute -top-12 left-1/2 flex size-9 -translate-x-1/2 items-center justify-center rounded-full border border-line bg-surface text-muted shadow-card hover:text-ink"
              >
                <ArrowDown size={17} />
              </motion.button>
            )}
          </AnimatePresence>
          <div className="mx-auto w-full max-w-3xl">
            {stage === 'ready_for_market' && (
              <div className="mb-2 xl:hidden">
                <Button
                  className="w-full"
                  icon={<Sparkles size={16} />}
                  loading={chat.startingMarket}
                  disabled={chat.streaming}
                  onClick={chat.startMarket}
                >
                  {t.market.analyze}
                </Button>
              </div>
            )}
            <div className="no-scrollbar -mx-3 mb-2 flex gap-2 overflow-x-auto px-3 sm:mx-0 sm:px-0">
              {t.chat.quickReplies.map((reply) => (
                <button
                  key={reply}
                  type="button"
                  disabled={chat.streaming || chat.state !== 'ready'}
                  onClick={() => chat.send(reply)}
                  className="h-8 shrink-0 rounded-full border border-line-strong bg-surface px-3.5 text-[13px] text-ink transition-colors hover:bg-surface-2 disabled:opacity-50"
                >
                  {reply}
                </button>
              ))}
              <button
                type="button"
                onClick={() => setSheetOpen(true)}
                className="flex h-8 shrink-0 items-center gap-1.5 rounded-full border border-line-strong bg-surface px-3.5 text-[13px] text-ink transition-colors hover:bg-surface-2 xl:hidden"
              >
                <WalletCards size={14} aria-hidden /> {t.costs.title}
              </button>
            </div>
            <ChatInput ref={input} onSend={chat.send} busy={chat.streaming} disabled={chat.state !== 'ready'} />
            <p className="mt-1.5 hidden text-center text-[11px] text-subtle sm:block">{enterToSend ? t.chat.hint : t.chat.hintNoEnter}</p>
          </div>
        </div>
      </section>

      {/* Cost panel: side column on wide screens */}
      <aside className="hidden w-[360px] shrink-0 flex-col border-l border-line bg-surface xl:flex" aria-label={t.costs.title}>
        <div className="scroll-thin min-h-0 flex-1 overflow-y-auto p-5">
          {chat.state === 'loading' ? <Skeleton className="h-28 w-full rounded-2xl" /> : <CostPanel chat={chat} unit={unit} />}
        </div>
        <div className="border-t border-line p-4">
          <MarketButton chat={chat} />
        </div>
      </aside>

      {/* …and a bottom sheet below xl */}
      <Dialog open={sheetOpen} onClose={() => setSheetOpen(false)} title={t.costs.title} closeLabel={t.common.close} footer={<MarketButton chat={chat} />}>
        <CostPanel chat={chat} unit={unit} />
      </Dialog>
    </div>
  );
}
