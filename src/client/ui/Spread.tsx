import type { CSSProperties } from 'react';
import { wholeDollars } from '../../shared/packet.ts';
import { LitWindow } from './Icon.tsx';
import '../pages/taxes.css';
import { tx } from '../rich.tsx';

interface SpreadProps {
  /** What each similar home says this one should be valued at. */
  values: number[];
  middle: number;
  yours: number;
  /** Lights the window: there is something to file, and still time. */
  needsOwner: boolean;
}

const ROOM_AT_THE_ENDS = 0.04;

/** Every similar home on one line of dollars, with the middle one and the owner's own. */
export function Spread({ values, middle, yours, needsOwner }: SpreadProps) {
  const lowest = Math.min(...values, yours);
  const width = Math.max(...values, yours) - lowest || 1;
  const at = (value: number) =>
    `${100 * (ROOM_AT_THE_ENDS + ((value - lowest) / width) * (1 - 2 * ROOM_AT_THE_ENDS))}%`;
  const place = (value: number) => ({ '--at': at(value) }) as CSSProperties;
  return (
    <figure className="spread">
      <figcaption className="unseen">
        {tx`${values.length} similar homes run from ${wholeDollars(Math.min(...values))} to ${wholeDollars(Math.max(...values))}. The middle is ${wholeDollars(middle)}, and the county says ${wholeDollars(yours)} for this one.`}
      </figcaption>
      <div aria-hidden="true">
        <span className="spread-label above" style={place(yours)}>
          {tx`The county says ${<strong>{wholeDollars(yours)}</strong>}`}
        </span>
        <div className="spread-line">
          {values.map((value, i) => (
            <span key={i} className="spread-dot" style={place(value)} />
          ))}
          <span className="spread-middle" style={place(middle)} />
          <span className={`spread-yours ${needsOwner ? '' : 'plain'}`} style={place(yours)}>
            {needsOwner && <LitWindow />}
          </span>
        </div>
        <span className="spread-label" style={place(middle)}>
          {tx`The middle of ${values.length} like it is ${<strong>{wholeDollars(middle)}</strong>}`}
        </span>
      </div>
    </figure>
  );
}
