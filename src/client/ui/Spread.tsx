import type { CSSProperties } from 'react';
import { wholeDollars } from '../../shared/packet.ts';
import { LitWindow } from './Icon.tsx';

interface SpreadProps {
  /** What each similar home says this one should be valued at. */
  values: number[];
  middle: number;
  yours: number;
  isTooHigh: boolean;
}

const ROOM_AT_THE_ENDS = 0.04;

/** Every similar home on one line of dollars, with the middle one and the owner's own. */
export function Spread({ values, middle, yours, isTooHigh }: SpreadProps) {
  const lowest = Math.min(...values, yours);
  const width = Math.max(...values, yours) - lowest || 1;
  const at = (value: number) =>
    `${100 * (ROOM_AT_THE_ENDS + ((value - lowest) / width) * (1 - 2 * ROOM_AT_THE_ENDS))}%`;
  const place = (value: number) => ({ '--at': at(value) }) as CSSProperties;
  return (
    <figure className="spread">
      <figcaption className="unseen">
        {values.length} similar homes run from {wholeDollars(Math.min(...values))} to{' '}
        {wholeDollars(Math.max(...values))}. The middle is {wholeDollars(middle)}, and the county says{' '}
        {wholeDollars(yours)} for this one.
      </figcaption>
      <div aria-hidden="true">
        <span className="spread-label above" style={place(yours)}>
          The county says <strong>{wholeDollars(yours)}</strong>
        </span>
        <div className="spread-line">
          {values.map((value, i) => (
            <span key={i} className="spread-dot" style={place(value)} />
          ))}
          <span className="spread-middle" style={place(middle)} />
          <span className={`spread-yours ${isTooHigh ? '' : 'plain'}`} style={place(yours)}>
            {isTooHigh && <LitWindow />}
          </span>
        </div>
        <span className="spread-label" style={place(middle)}>
          The middle one says <strong>{wholeDollars(middle)}</strong>
        </span>
      </div>
    </figure>
  );
}
