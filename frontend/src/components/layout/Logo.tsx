import { ArrowRight } from 'lucide-react';
import { RobotHead } from '@/components/brand/RobotHead';
import { cn } from '@/utils/cn';
import { IconButton } from '../ui/Button';

/**
 * Brand assets (public/):
 *   logo.png       — robot-head icon as PNG (the app draws it inline via <RobotHead>)
 *   logo-text.png  — "Smart Price AI" wordmark only: header, mobile menu (next to the icon)
 *   logo-full.png  — original icon + wordmark in one image (kept for documents / sharing)
 *   favicon.png    — browser tab
 * The icon is the robot head from the brand robot; logo-text.png is the original wordmark.
 */
export function Logo({ size = 32, className }: { size?: number; className?: string }) {
  return <RobotHead size={size} className={cn('shrink-0', className)} />;
}

/**
 * Header logo: the robot-head icon and the "Smart Price AI" wordmark are drawn separately
 * (logo.png + logo-text.png), so the icon can be smaller than in the original artwork
 * while the wordmark keeps its size.
 */
export function Brand({ icon = 28, text = 16 }: { icon?: number; text?: number }) {
  return (
    <span className="flex shrink-0 items-center gap-1.5 select-none" role="img" aria-label="Smart Price AI">
      {/* antenna makes the head sit low next to the wordmark: lift it a touch */}
      <Logo size={icon} className="-translate-y-[9%]" />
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

/** Closed-menu toggle: shows the robot head; on hover/focus it turns into a right arrow ("open"). */
export function HeadToggle({ label, onClick, className }: { label: string; onClick: () => void; className?: string }) {
  return (
    <IconButton label={label} onClick={onClick} className={cn('group', className)}>
      <span className="relative grid size-7 place-items-center">
        <Logo size={28} className="transition-opacity duration-150 group-hover:opacity-0 group-focus-visible:opacity-0" />
        <ArrowRight size={19} className="absolute opacity-0 transition-opacity duration-150 group-hover:opacity-100 group-focus-visible:opacity-100" aria-hidden />
      </span>
    </IconButton>
  );
}
