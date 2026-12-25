import type { CSSProperties, ReactNode } from 'react';
import { LitWindow } from './Icon.tsx';
import '../pages/taxes.css';

interface SpreadProps {
  /** One for each similar home, in dollars. */
  values: number[];
  middle: number;
  yours: number;
  /** Lights the window: there is something to do, and still time. */
  needsOwner: boolean;
  words: { yours: ReactNode; middle: ReactNode /** For someone who can't see the line. */; all: ReactNode };
}

const ROOM_AT_THE_ENDS = 0.04;

/** Every similar home on one line of dollars, with the middle one and the owner's own. */
export function Spread({ values, middle, yours, needsOwner, words }: SpreadProps) {
  const lowest = Math.min(...values, yours);
  const width = Math.max(...values, yours) - lowest || 1;
  const at = (value: number) =>
    `${100 * (ROOM_AT_THE_ENDS + ((value - lowest) / width) * (1 - 2 * ROOM_AT_THE_ENDS))}%`;
  const place = (value: number) => ({ '--at': at(value) }) as CSSProperties;
  return (
    <figure className="spread">
      <figcaption className="unseen">{words.all}</figcaption>
      <div aria-hidden="true">
        <span className="spread-label above" style={place(yours)}>
          {words.yours}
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
          {words.middle}
        </span>
      </div>
    </figure>
  );
}
