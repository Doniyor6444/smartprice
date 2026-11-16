import { useEffect, useId, useRef, type PointerEvent, type ReactNode } from 'react';
import { createPortal } from 'react-dom';
import { X } from 'lucide-react';
import { useMediaQuery } from '@/hooks/useMediaQuery';
import { cn } from '@/utils/cn';
import { IconButton } from './Button';

interface DialogProps {
  open: boolean;
  onClose: () => void;
  title: ReactNode;
  children: ReactNode;
  closeLabel: string;
  /** On phones the dialog becomes a bottom sheet. */
  className?: string;
  footer?: ReactNode;
}

const openStack: symbol[] = [];

/** Accessible modal: focus moves in, Escape closes, focus returns to the opener, body scroll locked. */
export function Dialog({ open, onClose, title, children, closeLabel, className, footer }: DialogProps) {
  const titleId = useId();
  const panel = useRef<HTMLDivElement>(null);
  const isPhone = useMediaQuery('(max-width: 639px)');
  // Pulling the handle down closes the sheet; the panel follows the finger.
  const pull = useRef<{ startY: number; dy: number } | null>(null);
  const onPullStart = (e: PointerEvent) => {
    pull.current = { startY: e.clientY, dy: 0 };
    e.currentTarget.setPointerCapture(e.pointerId);
  };
  const onPullMove = (e: PointerEvent) => {
    if (!pull.current || !panel.current) return;
    pull.current.dy = Math.max(0, e.clientY - pull.current.startY);
    panel.current.style.transform = `translateY(${pull.current.dy}px)`;
  };
  const onPullEnd = () => {
    const dy = pull.current?.dy ?? 0;
    pull.current = null;
    if (panel.current) panel.current.style.transform = '';
    if (dy > 110) onClose();
  };
  const closeRef = useRef(onClose);
  closeRef.current = onClose;

  useEffect(() => {
    if (!open) return;
    const opener = document.activeElement as HTMLElement | null;
    const token = Symbol('dialog');
    openStack.push(token);
    const onKey = (e: KeyboardEvent) => {
      if (openStack[openStack.length - 1] !== token) return; // only the top-most dialog reacts
      if (e.key === 'Escape') closeRef.current();
      if (e.key === 'Tab' && panel.current) {
        const focusable = panel.current.querySelectorAll<HTMLElement>(
          'button:not([disabled]), [href], input:not([disabled]), select, textarea, [tabindex]:not([tabindex="-1"])',
        );
        if (!focusable.length) return;
        const first = focusable[0];
        const last = focusable[focusable.length - 1];
        if (e.shiftKey && document.activeElement === first) {
          e.preventDefault();
          last.focus();
        } else if (!e.shiftKey && document.activeElement === last) {
          e.preventDefault();
          first.focus();
        }
      }
    };
    document.addEventListener('keydown', onKey);
    const timer = window.setTimeout(() => {
      const target = panel.current?.querySelector<HTMLElement>('[data-autofocus]') ?? panel.current;
      target?.focus();
    }, 30);
    return () => {
      openStack.splice(openStack.indexOf(token), 1);
      document.removeEventListener('keydown', onKey);
      window.clearTimeout(timer);
      opener?.focus?.();
    };
  }, [open]);

  if (!open) return null;
  return createPortal(
    <div className="fixed inset-0 z-[60] flex items-end justify-center sm:items-center sm:p-6">
      <div className="absolute inset-0 animate-fade bg-black/40" onClick={onClose} aria-hidden />
      <div
        ref={panel}
        role="dialog"
        aria-modal="true"
        aria-labelledby={titleId}
        tabIndex={-1}
        className={cn(
          'relative flex max-h-[92dvh] w-full flex-col overflow-hidden rounded-t-3xl bg-surface shadow-pop outline-none sm:max-w-lg sm:rounded-2xl',
          isPhone ? 'animate-sheet' : 'animate-pop',
          className,
        )}
      >
        {isPhone && (
          <div
            className="flex shrink-0 cursor-grab touch-none justify-center pt-2.5 pb-2"
            onPointerDown={onPullStart}
            onPointerMove={onPullMove}
            onPointerUp={onPullEnd}
            onPointerCancel={onPullEnd}
            aria-hidden
          >
            <div className="h-1 w-10 rounded-full bg-line-strong" />
          </div>
        )}
        <header className="flex items-center justify-between gap-3 px-5 pt-2 pb-2 sm:pt-4">
          <h2 id={titleId} className="text-lg font-semibold tracking-tight">
            {title}
          </h2>
          <IconButton label={closeLabel} size="sm" onClick={onClose}>
            <X size={18} />
          </IconButton>
        </header>
        <div className="scroll-thin min-h-0 flex-1 overflow-y-auto overscroll-contain px-5 pb-5">{children}</div>
        {footer && <footer className="border-t border-line px-5 py-3 pb-[calc(env(safe-area-inset-bottom)+0.75rem)]">{footer}</footer>}
      </div>
    </div>,
    document.body,
  );
}
