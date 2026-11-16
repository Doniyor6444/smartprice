import { memo } from 'react';
import { AlertTriangle, Check, Copy, Plus, RotateCcw } from 'lucide-react';
import { useLanguage } from '@/contexts/LanguageContext';
import { useClipboard } from '@/hooks/useClipboard';
import { useRevealedText } from '@/hooks/useRevealedText';
import type { UiMessage } from '@/hooks/useProductChat';
import { cn } from '@/utils/cn';
import { costRate } from '@/utils/format';
import { RichText } from '@/utils/richText';
import { SuggestionCard } from './SuggestionCard';

/**
 * What the assistant is doing while nothing is written yet. The label names the real step when the server
 * reports one (searching the web, saving a cost), so a few seconds of waiting read as work, not as a stall.
 */
export function TypingIndicator({ label }: { label: string }) {
  return (
    <span className="inline-flex h-7 items-center gap-2.5 text-[15px]" role="status" aria-live="polite">
      <span className="size-2 shrink-0 animate-breathe rounded-full bg-brand-text" aria-hidden />
      {/* Keyed by its text: a new step fades in instead of the words swapping under the eye. */}
      <span key={label} className="text-shimmer animate-fade">
        {label}
      </span>
    </span>
  );
}

function CopyButton({ text }: { text: string }) {
  const { t } = useLanguage();
  const { copied, copy } = useClipboard();
  return (
    <button
      type="button"
      onClick={() => copy(text)}
      aria-label={copied ? t.chat.copied : t.chat.copy}
      title={copied ? t.chat.copied : t.chat.copy}
      className="-ml-2.5 mt-0.5 flex size-9 items-center justify-center rounded-lg text-subtle transition-colors hover:text-ink md:opacity-0 md:group-hover:opacity-100 md:focus-visible:opacity-100"
    >
      {copied ? <Check size={15} className="text-brand-text" aria-hidden /> : <Copy size={15} aria-hidden />}
    </button>
  );
}

interface MessageBubbleProps {
  message: UiMessage;
  unit: string;
  onResend: (id: string) => void;
  onConfirmSuggestions: (id: string, rows: { id: string; accepted: boolean; amount?: number }[]) => Promise<void>;
}

export const MessageBubble = memo(function MessageBubble({ message, unit, onResend, onConfirmSuggestions }: MessageBubbleProps) {
  if (message.role === 'user') {
    return (
      <div className="flex animate-in justify-end">
        <div className="max-w-[85%] rounded-[22px] rounded-br-md bg-surface px-4 py-2.5 text-base leading-relaxed whitespace-pre-wrap text-ink shadow-card sm:max-w-[75%] sm:text-[15px]">
          {message.content}
        </div>
      </div>
    );
  }

  return <AssistantMessage message={message} unit={unit} onResend={onResend} onConfirmSuggestions={onConfirmSuggestions} />;
});

/** The assistant speaks on the page itself, without a bubble: the reply is the content, not a box around it. */
function AssistantMessage({ message, unit, onResend, onConfirmSuggestions }: MessageBubbleProps) {
  const { t } = useLanguage();
  const { shown, revealing } = useRevealedText(message.content, Boolean(message.streaming));
  const waiting = Boolean(message.streaming) && !message.content;
  const writing = Boolean(message.streaming) || revealing;
  // Cards and chips follow the text they belong to, not race ahead of it.
  const settled = !revealing;

  return (
    <div className="group animate-in">
      <span className="sr-only">{t.chat.assistant}:</span>
      {(message.content || waiting) && (
        <div className={cn('max-w-full text-base leading-relaxed text-ink sm:text-[15px]', message.local && 'text-muted')}>
          {waiting ? (
            <TypingIndicator label={t.chat.activity[message.activity ?? 'thinking']} />
          ) : (
            <div className="break-words">
              <RichText text={shown} />
              {writing && <span className="ml-0.5 inline-block h-[1.1em] w-[2px] translate-y-[0.2em] animate-pulse rounded-full bg-ink" aria-hidden />}
            </div>
          )}
        </div>
      )}

      {settled && message.costsAdded && message.costsAdded.length > 0 && (
        <ul className="mt-2.5 flex flex-wrap gap-1.5" aria-label={t.chat.costAdded}>
          {message.costsAdded.map((cost) => (
            <li key={cost.id} className="flex max-w-full animate-in items-center gap-1.5 rounded-full bg-brand-soft py-1.5 pr-3 pl-2 text-[13px] text-brand-text">
              <Plus size={13} strokeWidth={2.6} aria-hidden />
              <span className="truncate font-medium">{cost.name}</span>
              <span className="shrink-0 num">{costRate(cost, unit, t)}</span>
            </li>
          ))}
        </ul>
      )}

      {settled && message.suggestions && message.suggestions.length > 0 && (
        <SuggestionCard
          items={message.suggestions}
          source={message.suggestionsSource ?? 'ai'}
          done={message.suggestionsDone}
          unit={unit}
          onConfirm={(rows) => onConfirmSuggestions(message.id, rows)}
        />
      )}

      {message.failed && (
        <div role="alert" className="mt-2 flex flex-wrap items-center gap-x-3 gap-y-1 rounded-xl bg-danger-soft px-3 py-2.5 text-sm text-danger">
          <span className="flex items-center gap-1.5">
            <AlertTriangle size={15} aria-hidden />
            {message.failed || t.chat.failed}
          </span>
          <button type="button" onClick={() => onResend(message.id)} className="flex items-center gap-1 font-semibold underline-offset-2 hover:underline">
            <RotateCcw size={14} aria-hidden /> {t.chat.resend}
          </button>
        </div>
      )}

      {!writing && message.content && !message.failed && <CopyButton text={message.content} />}
    </div>
  );
}
