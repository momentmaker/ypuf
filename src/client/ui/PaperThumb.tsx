import type { Signer } from '../../shared/signing.ts';
import './paper-thumb.css';

type Line = 'signed' | 'mine' | 'waiting';

const SCRIBBLE = 'c4-12 7 4 11-3s6 4 9-1 5 2 8 1';
/** More lines than this don't fit on so small a paper. */
const MOST_LINES = 4;

interface PaperThumbProps {
  signers: Pick<Signer, 'id' | 'signedAt'>[];
  /** The owner signs next, so the open lines of the owner are lit. */
  mine: string[];
}

/** A paper from far away, with who has signed. The words below it say who hasn't. */
export function PaperThumb({ signers, mine }: PaperThumbProps) {
  const lines = signers.slice(0, MOST_LINES).map(({ id, signedAt }): { id: string; line: Line } => ({
    id,
    line: signedAt !== null ? 'signed' : mine.includes(id) ? 'mine' : 'waiting',
  }));
  return (
    <svg className="paper-thumb" viewBox="0 0 120 150" aria-hidden="true">
      <rect width={120} height={150} fill="#fff" />
      <path d="M14 20h56" stroke="#33415f" strokeWidth={7} />
      <path d="M14 36h92M14 45h92M14 54h64M14 63h92M14 72h92M14 81h48" stroke="#cdd5e2" strokeWidth={3} />
      {lines.map(({ id, line }, i) => (
        <g key={id} transform={`translate(${14 + (i % 2) * 50} ${lines.length > 2 && i < 2 ? 108 : 134})`}>
          {line === 'mine' && <rect x={-2} y={-19} width={46} height={18} fill="#ffd27a" rx={3} />}
          {line === 'signed' && (
            <path
              d={`M3-4${SCRIBBLE}`}
              fill="none"
              stroke="#1f4a86"
              strokeWidth={2.2}
              strokeLinecap="round"
            />
          )}
          <path
            d="M0 0h42"
            stroke="#6c7a96"
            strokeWidth={1.8}
            strokeDasharray={line === 'waiting' ? '4 3' : undefined}
          />
        </g>
      ))}
    </svg>
  );
}
