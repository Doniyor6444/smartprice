import { forwardRef, useImperativeHandle, useLayoutEffect, useRef, useState, type KeyboardEvent } from 'react';
import { ArrowUp, Loader2 } from 'lucide-react';
import { useLanguage } from '@/contexts/LanguageContext';
import { usePreferences } from '@/contexts/PreferencesContext';
import { cn } from '@/utils/cn';

const MAX = 2000;

interface ChatInputProps {
  onSend: (text: string) => void;
  busy?: boolean;
  disabled?: boolean;
  placeholder?: string;
  minLength?: number;
  maxLength?: number;
  submitLabel?: string;
  autoFocus?: boolean;
  /** Visual size: the welcome screen uses the larger variant. */
  size?: 'md' | 'lg';
  className?: string;
}

export interface ChatInputHandle {
  focus: () => void;
  setValue: (value: string) => void;
}

/** Auto-growing textarea with Enter-to-send (configurable), Shift+Enter for a new line. */
export const ChatInput = forwardRef<ChatInputHandle, ChatInputProps>(function ChatInput(
  { onSend, busy, disabled, placeholder, minLength = 1, maxLength = MAX, submitLabel, autoFocus, size = 'md', className },
  ref,
) {
  const { t } = useLanguage();
  const { enterToSend } = usePreferences();
  const [value, setValue] = useState('');
  const area = useRef<HTMLTextAreaElement>(null);

  useImperativeHandle(ref, () => ({
    focus: () => area.current?.focus(),
    setValue: (v: string) => {
      setValue(v);
      requestAnimationFrame(() => area.current?.focus());
    },
  }));

  useLayoutEffect(() => {
    const el = area.current;
    if (!el) return;
    el.style.height = 'auto';
    el.style.height = `${Math.min(el.scrollHeight, 200)}px`;
  }, [value]);

  const trimmed = value.trim();
  const tooLong = value.length > maxLength;
  const canSend = !busy && !disabled && trimmed.length >= minLength && !tooLong;

  const submit = () => {
    if (!canSend) return;
    onSend(trimmed);
    setValue('');
  };

  const onKeyDown = (e: KeyboardEvent<HTMLTextAreaElement>) => {
    if (e.key !== 'Enter' || e.nativeEvent.isComposing) return;
    const wantsSend = enterToSend ? !e.shiftKey : e.ctrlKey || e.metaKey;
    if (wantsSend) {
      e.preventDefault();
      submit();
    }
  };

  return (
    <form
      onSubmit={(e) => {
        e.preventDefault();
        submit();
      }}
      className={cn(
        'group relative flex items-end gap-2 rounded-[22px] border border-line-strong bg-surface p-1.5 pl-4 shadow-card transition-[border-color,box-shadow] focus-within:border-brand/70 focus-within:ring-4 focus-within:ring-brand/12',
        disabled && 'opacity-70',
        className,
      )}
    >
      <textarea
        ref={area}
        rows={1}
        value={value}
        autoFocus={autoFocus}
        disabled={disabled}
        onChange={(e) => setValue(e.target.value)}
        onKeyDown={onKeyDown}
        placeholder={busy ? t.chat.placeholderBusy : (placeholder ?? t.chat.placeholder)}
        aria-label={placeholder ?? t.chat.placeholder}
        aria-invalid={tooLong || undefined}
        enterKeyHint="send"
        className={cn(
          'scroll-thin max-h-[200px] min-w-0 flex-1 resize-none bg-transparent leading-6 text-ink outline-none placeholder:text-subtle',
          size === 'lg' ? 'py-2.5 text-base' : 'py-2 text-base sm:text-[15px]',
        )}
      />
      {tooLong && (
        <span className="absolute -top-6 right-3 text-xs text-danger" role="alert">
          {t.chat.tooLong(maxLength)}
        </span>
      )}
      <button
        type="submit"
        disabled={!canSend}
        aria-label={submitLabel ?? t.chat.send}
        title={submitLabel ?? t.chat.send}
        className={cn(
          'flex shrink-0 items-center justify-center rounded-full bg-brand text-brand-ink transition-[background-color,transform,opacity] duration-150 hover:bg-brand-hover active:scale-90 disabled:bg-surface-3 disabled:text-subtle',
          size === 'lg' ? 'size-11' : 'size-10',
        )}
      >
        {busy ? <Loader2 size={18} className="animate-spin" /> : <ArrowUp size={19} strokeWidth={2.4} />}
      </button>
    </form>
  );
});
