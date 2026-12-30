import type { ReactNode } from 'react';
import './drawn-row.css';

interface DrawnRowProps {
  picture: ReactNode;
  /** A link here takes a tap anywhere on the row. */
  name: ReactNode;
  /** The one thing to know that the picture doesn't say. */
  about?: ReactNode;
  /** What shows the data, such as the last twelve rents. */
  middle?: ReactNode;
  /** An amount, a day, or what to do. */
  side?: ReactNode;
  /** What stays beside the words on a phone, because it's small. The rest goes below them. */
  beside?: 'middle' | 'side';
  /** What opens below the row, such as a form. */
  children?: ReactNode;
}

/** Rows that start with a picture and keep their columns under each other. */
export function DrawnRows({ title, children }: { title?: string; children: ReactNode }) {
  return (
    <>
      {title && <h3 className="drawn-rows-title">{title}</h3>}
      <ul className="drawn-rows">{children}</ul>
    </>
  );
}

export function DrawnRow({ picture, name, about, middle, side, beside, children }: DrawnRowProps) {
  return (
    <li className={beside && `beside-${beside}`}>
      <span className="drawn-row-picture">{picture}</span>
      <span className="drawn-row-words">
        <span className="name">{name}</span>
        {about && <span className="soft">{about}</span>}
      </span>
      {middle && <span className="drawn-row-middle">{middle}</span>}
      {side && <span className="drawn-row-side">{side}</span>}
      {children && <div className="drawn-row-more">{children}</div>}
    </li>
  );
}

interface AmountProps {
  children?: ReactNode;
  note?: ReactNode;
  isLate?: boolean;
}

/** What somebody owes or pays, with a few words below it. */
export function Amount({ children, note, isLate = false }: AmountProps) {
  return (
    <span className="drawn-amount">
      {children && <b>{children}</b>}
      {note && <span className={isLate ? 'late' : 'soft'}>{note}</span>}
    </span>
  );
}
