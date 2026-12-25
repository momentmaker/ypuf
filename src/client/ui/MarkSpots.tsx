import { type Mark, PAGE_PARTS } from '../../shared/own-papers.ts';
import type { SignedLine } from '../../shared/signing.ts';
import { t } from '../../shared/translate.ts';
import './mark-spots.css';

interface MarkSpotsProps {
  index: number;
  marks: readonly Mark[];
  signers?: readonly SignedLine[];
  /** Whoever is looking, so that their own places stand out. */
  me?: { name: string; role: string };
}

const wordsFor = ({ kind, name }: Mark): string => {
  if (kind === 'signature') return t`${name} signs here`;
  if (kind === 'initials') return t`Initials of ${name}`;
  return t`Date, ${name}`;
};

/** Where somebody still has to sign on this page. */
export function MarkSpots({ index, marks, signers = [], me }: MarkSpotsProps) {
  const place = (parts: number) => `${(parts / PAGE_PARTS) * 100}%`;
  const isSigned = (mark: Mark) =>
    signers.some(({ name, role, signedAt }) => name === mark.name && role === mark.role && signedAt !== null);
  return marks
    .filter((mark) => mark.page === index && !isSigned(mark))
    .map((mark, i) => (
      <span
        key={i}
        className={`mark-spot ${me && (me.name !== mark.name || me.role !== mark.role) ? 'other' : ''}`}
        style={{ left: place(mark.x), top: place(mark.y), width: place(mark.w), height: place(mark.h) }}
      >
        <span>{wordsFor(mark)}</span>
      </span>
    ));
}
