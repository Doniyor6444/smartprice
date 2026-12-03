import { memo } from 'react';
import { motion } from 'framer-motion';
import { AlertTriangle, Check, Copy, Plus, RotateCcw, ThumbsDown, ThumbsUp } from 'lucide-react';
import { useLanguage } from '@/contexts/LanguageContext';
import { useToast } from '@/contexts/ToastContext';
import { useClipboard } from '@/hooks/useClipboard';
import { useFeedback } from '@/hooks/useFeedback';
import type { UiMessage } from '@/hooks/useProductChat';
import { cn } from '@/utils/cn';
import { costRate } from '@/utils/format';
import { useRevealedText } from '@/hooks/useRevealedText';
import { RichText } from '@/utils/richText';
import { Logo } from '../layout/Logo';
import { IconButton } from '../ui/Button';
import { MarketPreviewCard } from './MarketPreviewCard';
import { SuggestionCard } from './SuggestionCard';

export function TypingIndicator({ label }: { label: string }) {
  return (
    <span className="inline-flex items-center gap-2 text-sm text-muted" role="status" aria-label={label}>
      <span className="flex gap-1" aria-hidden>
        {[0, 1, 2].map((i) => (
          <motion.span
            key={i}
            className="size-1.5 rounded-full bg-brand"
            animate={{ opacity: [0.25, 1, 0.25], y: [0, -2, 0] }}
            transition={{ duration: 1, repeat: Infinity, delay: i * 0.15 }}
          />
        ))}
      </span>
      {label}
    </span>
  );
}

function Actions({ message }: { message: UiMessage }) {
  const { t } = useLanguage();
  const notify = useToast();
  const { copied, copy } = useClipboard();
  const { vote, toggle } = useFeedback(message.id);
  const rate = (value: 'up' | 'down') => {
    if (vote !== value) notify(t.chat.feedbackThanks, 'info');
    toggle(value);
  };
  return (
    <div className="-ml-1.5 mt-1 flex items-center gap-0.5 opacity-100 transition-opacity md:opacity-0 md:group-hover:opacity-100 md:focus-within:opacity-100">
      <IconButton label={copied ? t.chat.copied : t.chat.copy} size="sm" onClick={() => copy(message.content)}>
        {copied ? <Check size={15} className="text-brand-text" /> : <Copy size={15} />}
      </IconButton>
      {!message.local && (
        <>
          <IconButton label={t.chat.helpful} size="sm" aria-pressed={vote === 'up'} active={vote === 'up'} onClick={() => rate('up')}>
            <ThumbsUp size={15} className={vote === 'up' ? 'fill-current text-brand-text' : ''} />
          </IconButton>
          <IconButton label={t.chat.notHelpful} size="sm" aria-pressed={vote === 'down'} active={vote === 'down'} onClick={() => rate('down')}>
            <ThumbsDown size={15} className={vote === 'down' ? 'fill-current' : ''} />
          </IconButton>
        </>
      )}
    </div>
  );
}

interface MessageBubbleProps {
  message: UiMessage;
  unit: string;
  onResend: (id: string) => void;
  onConfirmSuggestions: (id: string, rows: { id: string; accepted: boolean; amount?: number }[]) => Promise<void>;
}

export const MessageBubble = memo(function MessageBubble({ message, unit, onResend, onConfirmSuggestions }: MessageBubbleProps) {
  const { t } = useLanguage();
  // Streamed text is shown at an even pace; history and user messages come back whole.
  const { shown, revealing } = useRevealedText(message.content, Boolean(message.streaming));
  const writing = Boolean(message.streaming) || revealing;

  if (message.role === 'user') {
    return (
      <motion.div
        initial={{ opacity: 0, y: 8 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ duration: 0.22, ease: [0.22, 1, 0.36, 1] }}
        className="flex justify-end"
      >
        <div className="max-w-[85%] rounded-[20px] rounded-br-md bg-brand px-4 py-2.5 text-[15px] leading-relaxed whitespace-pre-wrap text-brand-ink sm:max-w-[75%]">
          {message.content}
        </div>
      </motion.div>
    );
  }

  const waiting = message.streaming && !message.content;
  return (
    <motion.div
      initial={{ opacity: 0, y: 8 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ duration: 0.25, ease: [0.22, 1, 0.36, 1] }}
      className="group flex gap-3"
    >
      <span className="mt-0.5 hidden size-8 shrink-0 items-center justify-center rounded-full border border-line bg-surface sm:flex" aria-hidden>
        <Logo size={20} />
      </span>
      <div className="min-w-0 flex-1">
        <span className="sr-only">{t.chat.assistant}:</span>
        {(message.content || waiting) && (
          <div
            className={cn(
              'w-fit max-w-full rounded-[20px] rounded-tl-md border border-line bg-surface px-4 py-3 text-[15px] leading-relaxed text-ink shadow-card sm:max-w-[92%]',
              message.local && 'border-dashed',
            )}
          >
            {waiting ? (
              <TypingIndicator label={message.activity ? t.chat.activity[message.activity] : t.chat.thinking} />
            ) : (
              <div className="break-words">
                <RichText text={shown} />
                {writing && <span className="ml-0.5 inline-block h-4 w-[2px] translate-y-0.5 animate-pulse bg-brand" aria-hidden />}
              </div>
            )}
          </div>
        )}

        {!revealing && message.costsAdded && message.costsAdded.length > 0 && (
          <ul className="mt-2 flex flex-wrap gap-1.5" aria-label={t.chat.costAdded}>
            {message.costsAdded.map((cost) => (
              <motion.li
                key={cost.id}
                initial={{ opacity: 0, scale: 0.95 }}
                animate={{ opacity: 1, scale: 1 }}
                className="flex max-w-full items-center gap-1.5 rounded-full bg-brand-soft py-1 pr-3 pl-2 text-xs text-brand-text"
              >
                <Plus size={13} strokeWidth={2.6} aria-hidden />
                <span className="truncate font-medium">{cost.name}</span>
                <span className="shrink-0 opacity-80 num">· {costRate(cost, unit, t)}</span>
              </motion.li>
            ))}
          </ul>
        )}

        {message.preview && <MarketPreviewCard preview={message.preview} />}

        {!revealing && message.suggestions && message.suggestions.length > 0 && (
          <SuggestionCard
            items={message.suggestions}
            source={message.suggestionsSource ?? 'ai'}
            done={message.suggestionsDone}
            unit={unit}
            onConfirm={(rows) => onConfirmSuggestions(message.id, rows)}
          />
        )}

        {message.failed && (
          <div role="alert" className="mt-2 flex flex-wrap items-center gap-x-3 gap-y-1 rounded-xl bg-danger-soft px-3 py-2 text-sm text-danger">
            <span className="flex items-center gap-1.5">
              <AlertTriangle size={15} aria-hidden />
              {message.failed || t.chat.failed}
            </span>
            <button
              type="button"
              onClick={() => onResend(message.id)}
              className="flex items-center gap-1 font-semibold underline-offset-2 hover:underline"
            >
              <RotateCcw size={14} aria-hidden /> {t.chat.resend}
            </button>
          </div>
        )}

        {!writing && message.content && !message.failed && <Actions message={message} />}
      </div>
    </motion.div>
  );
});
