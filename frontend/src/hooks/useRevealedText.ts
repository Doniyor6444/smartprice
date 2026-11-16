import { useEffect, useRef, useState } from 'react';

/** Characters per second when little text is waiting: about the pace of fast reading. */
const MIN_RATE = 90;
/** Ceiling, so that a long answer delivered in one piece is still on screen within a moment. */
const MAX_RATE = 1400;
/** The waiting text is shown within roughly 1 / CATCH_UP seconds: more text waiting, faster reveal. */
const CATCH_UP = 3;

/**
 * Shows streamed text at an even pace. A model sends its answer in bursts (and a fast one in a single
 * piece); put on the page as it arrives, that reads as the text jumping in. Here the visible length runs
 * after the received length, quicker the further behind it is, so the text flows however it was delivered.
 *
 * `live` is true while the text is being received. Text that was never live (history loaded from the
 * server) is returned whole, and so is everything when the person asked for reduced motion.
 */
export function useRevealedText(text: string, live: boolean): { shown: string; revealing: boolean } {
  const wasLive = useRef(live);
  if (live) wasLive.current = true;
  const animate = wasLive.current && !window.matchMedia('(prefers-reduced-motion: reduce)').matches;

  const [count, setCount] = useState(animate ? 0 : text.length);
  const position = useRef(count);
  const target = useRef(text.length);
  target.current = text.length;

  // Text taken back by the server (a "reset") shortens what is shown at once.
  if (position.current > text.length) {
    position.current = text.length;
    if (count > text.length) setCount(text.length);
  }

  const behind = animate && count < text.length;
  useEffect(() => {
    if (!behind) return;
    let frame = 0;
    let last = performance.now();
    const step = (now: number) => {
      const elapsed = Math.min(now - last, 100) / 1000; // a background tab must not release everything on return
      last = now;
      const waiting = target.current - position.current;
      const rate = Math.min(MAX_RATE, Math.max(MIN_RATE, waiting * CATCH_UP));
      position.current = Math.min(target.current, position.current + rate * elapsed);
      setCount(Math.floor(position.current));
      if (position.current < target.current) frame = requestAnimationFrame(step);
    };
    frame = requestAnimationFrame(step);
    return () => cancelAnimationFrame(frame);
  }, [behind]);

  if (!animate) return { shown: text, revealing: false };
  return { shown: closeEmphasis(text.slice(0, count)), revealing: count < text.length };
}

/**
 * A cut through the middle of **bold** would show the asterisks until the closing pair arrives.
 * The unfinished marker is dropped; the words after it are shown plain and turn bold when it closes.
 */
function closeEmphasis(partial: string): string {
  const markers = partial.match(/\*\*/g)?.length ?? 0;
  if (markers % 2 === 0) return partial.replace(/\*$/, '');
  const open = partial.lastIndexOf('**');
  return partial.slice(0, open) + partial.slice(open + 2);
}
