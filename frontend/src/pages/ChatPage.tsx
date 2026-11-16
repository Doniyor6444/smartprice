import { useCallback, useRef, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import { ArrowDown, ChevronUp, FileBarChart2, Loader2, RefreshCw, Sparkles, WalletCards } from 'lucide-react';
import { ChatInput, type ChatInputHandle } from '@/components/chat/ChatInput';
import { MessageBubble } from '@/components/chat/MessageBubble';
import { StageProgress } from '@/components/chat/StageProgress';
import { CostPanel, MarketButton } from '@/components/costs/CostPanel';
import { Button } from '@/components/ui/Button';
import { Skeleton } from '@/components/ui/Controls';
import { Dialog } from '@/components/ui/Dialog';
import { useLanguage } from '@/contexts/LanguageContext';
import { useLayout } from '@/contexts/LayoutContext';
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
      className="flex min-h-12 w-full items-center justify-between gap-3 rounded-2xl bg-hero px-4 py-2 text-left text-hero-ink transition-transform active:scale-[0.99]"
    >
      <span className="min-w-0">
        <span className="block text-[13px] font-medium">{t.chat.liveCost}</span>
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
  const { apiMode } = useLayout();
  const [sheetOpen, setSheetOpen] = useState(false);
  const input = useRef<ChatInputHandle>(null);
  const { scroller, content, atBottom, scrollToBottom } = useAutoScroll<HTMLDivElement, HTMLDivElement>(chat.state !== 'error');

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
        <div className="shrink-0 px-4 pt-[calc(env(safe-area-inset-top)+0.75rem)] pb-3 sm:px-6 lg:pt-5">
          <div className="mx-auto flex w-full max-w-3xl items-center gap-4">
            <div className="min-w-0 flex-1">
              {chat.product ? (
                <>
                  <h1 className="flex h-11 items-center truncate text-lg font-bold tracking-tight max-lg:pl-14 lg:h-auto">{chat.product.name}</h1>
                  <StageProgress stage={chat.product.stage} className="mt-2.5" />
                  <div className="mt-3 xl:hidden">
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

        <div ref={scroller} className="scroll-thin relative min-h-0 flex-1 overflow-y-auto overscroll-contain" aria-busy={chat.streaming}>
          {/* One child, always present: its height is what the scroll follower watches. */}
          <div ref={content}>
          {chat.state === 'loading' ? (
            <ChatSkeleton />
          ) : (
            <div className="mx-auto w-full max-w-3xl space-y-6 px-4 py-5 sm:px-6 sm:py-8">
              {apiMode === 'demo' && chat.messages.length <= 1 && (
                <p className="rounded-xl bg-warn-bg px-3.5 py-2.5 text-[13px] text-warn-ink">{t.nav.demoHint}</p>
              )}
              {chat.messages.map((message) => (
                <MessageBubble key={message.key} message={message} unit={unit} onResend={onResend} onConfirmSuggestions={onConfirm} />
              ))}
              {(stage === 'analyzing_market' || stage === 'done') && (
                <div className="flex animate-in">
                  <Link
                    to={stage === 'done' ? `/p/${id}/report` : `/p/${id}/market`}
                    className="flex h-11 items-center gap-2 rounded-xl bg-brand px-4 text-sm font-semibold text-brand-ink hover:bg-brand-hover"
                  >
                    {stage === 'done' ? <FileBarChart2 size={16} /> : <Loader2 size={16} className="animate-spin" />}
                    {stage === 'done' ? t.market.openReport : t.market.title}
                  </Link>
                </div>
              )}
            </div>
          )}
          </div>
        </div>

        {/* Composer */}
        <div className="relative shrink-0 px-4 pt-2 pb-[calc(env(safe-area-inset-bottom)+0.75rem)] sm:px-6">
          {!atBottom && (
            <button
              type="button"
              onClick={() => scrollToBottom()}
              aria-label={t.chat.scrollDown}
              className="absolute -top-13 left-1/2 flex size-10 -translate-x-1/2 animate-fade items-center justify-center rounded-full border border-line-strong bg-surface text-muted shadow-pop hover:text-ink"
            >
              <ArrowDown size={18} />
            </button>
          )}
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
            <div className="no-scrollbar -mx-4 flex gap-2 overflow-x-auto px-4 pt-1 pb-3 sm:mx-0 sm:px-1">
              {t.chat.quickReplies.map((reply) => (
                <button
                  key={reply}
                  type="button"
                  disabled={chat.streaming || chat.state !== 'ready'}
                  onClick={() => chat.send(reply)}
                  className="h-10 shrink-0 rounded-full bg-surface px-4 text-sm text-ink shadow-card disabled:opacity-50"
                >
                  {reply}
                </button>
              ))}
              <button
                type="button"
                onClick={() => setSheetOpen(true)}
                className="flex h-10 shrink-0 items-center gap-1.5 rounded-full bg-surface px-4 text-sm text-ink shadow-card xl:hidden"
              >
                <WalletCards size={14} aria-hidden /> {t.costs.title}
              </button>
            </div>
            <ChatInput ref={input} onSend={chat.send} busy={chat.streaming} disabled={chat.state !== 'ready'} />
          </div>
        </div>
      </section>

      {/* Cost panel: side column on wide screens */}
      <aside className="z-10 hidden w-[360px] shrink-0 flex-col bg-surface shadow-card xl:flex" aria-label={t.costs.title}>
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
