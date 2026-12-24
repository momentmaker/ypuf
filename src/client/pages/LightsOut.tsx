import { useEffect, useState } from 'react';
import type { HouseStyle } from '../../shared/house.ts';
import type { Outside } from '../../shared/outside.ts';
import { t } from '../../shared/translate.ts';
import { HouseOnLot } from '../street/Lot.tsx';
import { useSky } from '../street/SkyProvider.tsx';
import { useMatches } from '../ui/useMatches.ts';
import { NEIGHBORS } from './Neighbors.tsx';

const VISIT: Outside[] = [{ kind: 'visit', who: null, arrival: null }];
const SIGN: Outside[] = [{ kind: 'sign' }];

interface Chore {
  at: HouseStyle;
  needs: string;
  /** Null when the last word is the owner's. */
  handled: string | null;
  /** What it leaves outside. */
  outside?: Outside[];
}

/** In the order the lights go out. */
const EVENING: Chore[] = [
  { at: 'bungalow', needs: t`The sink leaks`, handled: t`The plumber’s here`, outside: VISIT },
  { at: 'farmhouse', needs: t`A pile of receipts`, handled: t`Filed for tax time` },
  { at: 'cottage', needs: t`The county wants more`, handled: t`Protest letter ready` },
  { at: 'ranch', needs: t`Who paid rent?`, handled: t`All in the books` },
  { at: 'two_story', needs: t`An ad to write`, handled: t`The ad is up`, outside: SIGN },
  { at: 'modern', needs: t`Needs your yes`, handled: null },
];

const HANDLED = EVENING.filter(({ handled }) => handled !== null).length;
const FIRST_MS = 1800;
const NEXT_MS = 1100;

/** The street doing what ypuf is for: one light after another goes out, until one waits for the owner. */
export function LightsOut() {
  const { season } = useSky();
  const isStill = useMatches('(prefers-reduced-motion: reduce)');
  const [count, setCount] = useState(0);
  const out = isStill ? HANDLED : count;
  useEffect(() => {
    if (out >= HANDLED) return;
    const timer = setTimeout(() => setCount(out + 1), out === 0 ? FIRST_MS : NEXT_MS);
    return () => clearTimeout(timer);
  }, [out]);
  return (
    <div className="street lights-out" aria-hidden="true">
      {NEIGHBORS.map((house) => {
        const place = EVENING.findIndex(({ at }) => at === house.style);
        const chore = EVENING[place];
        const isOut = place < out;
        return (
          <div className={`lot ${isOut ? 'off' : ''}`} key={house.style}>
            <HouseOnLot
              house={house}
              season={season}
              {...(isOut && chore?.outside && { outside: chore.outside })}
            />
            <div className="info">
              <p className="needs">{chore?.needs}</p>
              {chore?.handled && <p className="handled">{chore.handled}</p>}
            </div>
          </div>
        );
      })}
    </div>
  );
}
