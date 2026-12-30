import { type RefObject, useEffect, useRef } from 'react';
import { useLocation } from 'react-router';

/** After this, or once somebody does something, a page stays where it is. */
const MS_TO_SETTLE = 3000;
const TOUCHES = ['pointerdown', 'wheel', 'touchstart', 'keydown'] as const;

/** Goes to what the address points at, when that is folded away in here. `onFind` has to unfold it. */
export function useHashTarget(
  within: RefObject<HTMLElement | null>,
  onFind: (target: Element) => void,
): void {
  const { hash, key } = useLocation();
  const find = useRef(onFind);
  find.current = onFind;
  useEffect(() => {
    if (!hash) return;
    const go = () => {
      const target = within.current?.querySelector(`#${CSS.escape(hash.slice(1))}`);
      if (!target) return;
      find.current(target);
      requestAnimationFrame(() => target.scrollIntoView());
    };
    go();
    // What is above it may still be loading, and would push it out of sight.
    const watcher = new MutationObserver(go);
    watcher.observe(document.body, { childList: true, subtree: true });
    const stop = () => watcher.disconnect();
    const timer = setTimeout(stop, MS_TO_SETTLE);
    for (const touch of TOUCHES) window.addEventListener(touch, stop, { once: true, passive: true });
    return () => {
      stop();
      clearTimeout(timer);
      for (const touch of TOUCHES) window.removeEventListener(touch, stop);
    };
  }, [hash, key, within]);
}
