import { Box } from './shapes.tsx';
import './tax-box.css';

const PAPERS = [
  { fill: '#eef1f6', lines: '#8492ac', lean: -5 },
  { fill: '#f6ecd2', lines: '#b08f47', lean: 3 },
  { fill: '#dfe9f3', lines: '#6c87a6', lean: -2 },
  { fill: '#eef1f6', lines: '#8492ac', lean: 5 },
  { fill: '#f3ddd6', lines: '#c08a7c', lean: -3 },
  { fill: '#e3ecdf', lines: '#7f9d6d', lean: 2 },
  { fill: '#eef1f6', lines: '#8492ac', lean: 4 },
];

interface TaxBoxProps {
  year: number;
  /** How many papers are in it, of how many. */
  inside: number;
  all: number;
}

/** The box for the tax preparer. A paper goes in with each answer, and it closes after the last one. */
export function TaxBox({ year, inside, all }: TaxBoxProps) {
  const isFull = inside >= all;
  const gap = 176 / Math.max(1, all);
  // From the middle out, so that a few don't lean into one corner.
  const middle = (all - 1) / 2;
  const byDistance = Array.from({ length: all }, (_, i) => i).toSorted(
    (a, b) => Math.abs(a - middle) - Math.abs(b - middle),
  );
  const isIn = (place: number) => byDistance.indexOf(place) < inside;
  return (
    <svg className={`tax-box ${isFull ? 'is-full' : ''}`} viewBox="0 0 300 214" aria-hidden="true">
      <path d="M40 112h220v14H40z" fill="#7d5f40" />
      <g className="box-flaps">
        <path d="M40 114 6 88l12-12 34 34z" fill="#c9a57c" />
        <path d="M260 114l34-26-12-12-34 34z" fill="#b98f69" />
      </g>
      {PAPERS.slice(0, all).map(({ fill, lines, lean }, i) => (
        <g
          key={i}
          transform={`translate(${62 + gap * (i + 0.5) - 22} ${58 + (i % 3) * 9}) rotate(${lean} 22 60)`}
        >
          <g className={`box-paper ${isIn(i) ? '' : 'not-in'}`}>
            <Box x={0} y={0} width={44} height={86} fill={fill} />
            <path
              d="M8 14h20M8 24h28M8 34h24"
              stroke={lines}
              strokeWidth={3.4}
              strokeLinecap="round"
              fill="none"
            />
          </g>
        </g>
      ))}
      <Box x={40} y={118} width={220} height={96} fill="#c9a57c" />
      <Box x={40} y={118} width={220} height={7} fill="#b98f69" />
      <Box x={104} y={144} width={92} height={46} rx={3} fill="#f6efe0" />
      <text x={150} y={176} className="box-year" textAnchor="middle" fill="#4a3a22">
        {year}
      </text>
      <g className="box-lid">
        <path d="M34 104h232v16H34z" fill="#b98f69" />
        <path d="M136 104h28v30h-28z" fill="#e6d3b0" />
      </g>
    </svg>
  );
}
