import { useCallback, useEffect, useRef, useState } from 'react';

/** Closer to the bottom than this counts as "reading the latest". */
const NEAR_BOTTOM_PX = 80;
/** Growth up to this much is followed at once; a bigger block (a card of suggestions) is scrolled to smoothly. */
const SMOOTH_FROM_PX = 160;
/** How long after a wheel, touch or key press a scroll is taken to be the person's own. */
const USER_SCROLL_MS = 800;

/**
 * Keeps a scroll container pinned to the bottom while its content grows (a reply being written, a card
 * appearing), unless the person has scrolled up to read: then it stays put and `atBottom` turns false.
 *
 * `scroller` is the scrolling element and `content` its single child; the child is watched for size
 * changes, so growth is followed whatever causes it, not only what React state the caller knows about.
 * Pass `mounted: false` while the two elements are not rendered, so they are picked up again when they return.
 */
export function useAutoScroll<S extends HTMLElement, C extends HTMLElement>(mounted = true) {
  const scroller = useRef<S>(null);
  const content = useRef<C>(null);
  const pinned = useRef(true);
  const userScrollUntil = useRef(0);
  const [atBottom, setAtBottom] = useState(true);

  const scrollToBottom = useCallback((smooth = true) => {
    const el = scroller.current;
    if (!el) return;
    pinned.current = true;
    el.scrollTo({ top: el.scrollHeight, behavior: smooth ? 'smooth' : 'auto' });
  }, []);

  useEffect(() => {
    const el = scroller.current;
    const inner = content.current;
    if (!el || !inner) return;

    const distance = () => el.scrollHeight - el.scrollTop - el.clientHeight;
    const markUser = () => (userScrollUntil.current = performance.now() + USER_SCROLL_MS);
    const onScroll = () => {
      const near = distance() < NEAR_BOTTOM_PX;
      setAtBottom(near);
      // Only the person can unpin: our own smooth scroll passes through "far from the bottom" on its way down.
      if (near) pinned.current = true;
      else if (performance.now() < userScrollUntil.current) pinned.current = false;
    };
    const follow = () => {
      if (!pinned.current) return;
      const gap = distance();
      if (gap <= 0) return;
      const reduceMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
      el.scrollTo({ top: el.scrollHeight, behavior: gap > SMOOTH_FROM_PX && !reduceMotion ? 'smooth' : 'auto' });
    };

    el.addEventListener('scroll', onScroll, { passive: true });
    el.addEventListener('wheel', markUser, { passive: true });
    el.addEventListener('touchmove', markUser, { passive: true });
    el.addEventListener('keydown', markUser);
    el.addEventListener('pointerdown', markUser, { passive: true });
    const observer = new ResizeObserver(follow);
    observer.observe(inner);
    return () => {
      el.removeEventListener('scroll', onScroll);
      el.removeEventListener('wheel', markUser);
      el.removeEventListener('touchmove', markUser);
      el.removeEventListener('keydown', markUser);
      el.removeEventListener('pointerdown', markUser);
      observer.disconnect();
    };
  }, [mounted]);

  return { scroller, content, atBottom, scrollToBottom };
}
