import { useEffect, useLayoutEffect, useRef } from 'react';
import { useMatches } from '../ui/useMatches.ts';
import { eveningAt, nightfallAt } from './evening.ts';
import { useSky } from './SkyProvider.tsx';

/** About as long as the lights on the front page take to go out. */
const SUNSET_MS = 8000;
const TICK_MS = 100;

function scrolledShare(): number {
  const room = document.documentElement.scrollHeight - window.innerHeight;
  return room <= 0 ? 0 : Math.min(1, Math.max(0, window.scrollY / room));
}

/** For the moment before anyone knows who this is, so a stranger doesn't get noon first and then sunset. */
export function useSunsetForStrangers(): void {
  const { isKnownPlace, showEvening } = useSky();
  useLayoutEffect(() => {
    if (isKnownPlace) return;
    showEvening(eveningAt(0, 0));
    return () => showEvening(null);
  }, [isKnownPlace, showEvening]);
}

/** Makes the page one evening: the sun sets while someone watches, and it's midnight at the bottom. */
export function useEvening(): void {
  const { showEvening } = useSky();
  const isStill = useMatches('(prefers-reduced-motion: reduce)');
  useLayoutEffect(() => {
    showEvening(eveningAt(isStill ? 1 : 0, scrolledShare()));
    return () => showEvening(null);
  }, [showEvening, isStill]);
  useEffect(() => {
    const start = performance.now();
    const watched = () => (isStill ? 1 : Math.min(1, (performance.now() - start) / SUNSET_MS));
    const update = () => showEvening(eveningAt(watched(), scrolledShare()));
    const timer = setInterval(() => {
      update();
      if (watched() === 1) clearInterval(timer);
    }, TICK_MS);
    window.addEventListener('scroll', update, { passive: true });
    return () => {
      clearInterval(timer);
      window.removeEventListener('scroll', update);
    };
  }, [showEvening, isStill]);
}

const NIGHTFALL_MS = 3200;

/** Night comes once the last thing is done, whatever time it is. When it is dark already, nothing changes. */
export function useNightfall(isDone: boolean): void {
  const { sun, showEvening } = useSky();
  const isStill = useMatches('(prefers-reduced-motion: reduce)');
  const from = useRef(sun.height);
  useEffect(() => {
    if (!isDone) from.current = sun.height;
  }, [isDone, sun.height]);
  useEffect(() => {
    if (!isDone) return;
    const start = performance.now();
    const step = () => {
      const share = isStill ? 1 : Math.min(1, (performance.now() - start) / NIGHTFALL_MS);
      showEvening(nightfallAt(from.current, share));
      if (share === 1) clearInterval(timer);
    };
    const timer = setInterval(step, TICK_MS);
    return () => {
      clearInterval(timer);
      showEvening(null);
    };
  }, [isDone, isStill, showEvening]);
}
