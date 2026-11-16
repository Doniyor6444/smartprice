import { useState } from 'react';
import { cn } from '@/utils/cn';

/**
 * Brand assets (public/):
 *   logo.png       — icon only (square): chat avatar, welcome screen
 *   logo-text.png  — "Smart Price AI" wordmark only: header, mobile menu (next to the icon)
 *   logo-full.png  — original icon + wordmark in one image (kept for documents / sharing)
 *   favicon.png    — browser tab
 * All three were cut from the official Desktop/logo.jpg with its baked-in checkerboard removed.
 */
export function Logo({ size = 32, className }: { size?: number; className?: string }) {
  const [missing, setMissing] = useState(false);

  if (missing) {
    return (
      <span
        className={cn('inline-flex shrink-0 items-center justify-center rounded-[28%] bg-brand font-bold text-brand-ink', className)}
        style={{ width: size, height: size, fontSize: size * 0.42 }}
        aria-hidden
      >
        S
      </span>
    );
  }
  return (
    <img
      src="/logo.png"
      alt=""
      width={size}
      height={size}
      onError={() => setMissing(true)}
      className={cn('shrink-0 object-contain', className)}
      style={{ width: size, height: size }}
    />
  );
}

/**
 * Header logo: the brain icon and the "Smart Price AI" wordmark are drawn separately
 * (logo.png + logo-text.png), so the icon can be smaller than in the original artwork
 * while the wordmark keeps its size.
 */
export function Brand({ icon = 28, text = 16 }: { icon?: number; text?: number }) {
  return (
    <span className="flex shrink-0 items-center gap-1.5 select-none" role="img" aria-label="Smart Price AI">
      <Logo size={icon} />
      <img
        src="/logo-text.png"
        alt=""
        height={text}
        width={Math.round((text * 639) / 96)}
        className="block shrink-0"
        style={{ height: text, width: 'auto' }}
        draggable={false}
      />
    </span>
  );
}
