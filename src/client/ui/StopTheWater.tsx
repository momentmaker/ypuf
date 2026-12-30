import { t } from '../../shared/translate.ts';
import './stop-the-water.css';
import { Thing } from './Thing.tsx';
import type { ThingName } from './thing-names.ts';

const WHERE_TO_LOOK: [ThingName, string][] = [
  ['sink', t`Under the kitchen sink`],
  ['tank', t`By the water heater`],
  ['garage', t`In the garage`],
  ['lid', t`Under a lid by the street`],
];

/** For a home where nobody wrote down where the water shuts off. */
export function FindTheWater() {
  return (
    <>
      <p className="first-thing">{t`Look for the pipe that comes in.`}</p>
      <ul className="look-here">
        {WHERE_TO_LOOK.map(([thing, words]) => (
          <li key={thing}>
            <Thing name={thing} />
            {words}
          </li>
        ))}
      </ul>
      <HowToTurn />
    </>
  );
}

/** The two kinds there are, and which way each goes. They move, because that says it in every language. */
export function HowToTurn() {
  return (
    <ul className="turns">
      <li>
        <svg viewBox="0 0 96 96" aria-hidden="true">
          <Pipe />
          <g className="turning-wheel">
            <circle cx={48} cy={48} r={23} fill="none" stroke="#c5533c" strokeWidth={8} />
            <path d="M48 25v46M25 48h46" stroke="#c5533c" strokeWidth={6} />
            <circle cx={48} cy={48} r={7} fill="#8f3a29" />
            <circle cx={48} cy={25} r={3.4} fill="#fff" />
          </g>
          <path className="turn-arrow" d="M20 20a40 40 0 0 1 56 0" />
          <path className="turn-arrow" d="M77 8v13H64" />
        </svg>
        {t`A round handle: turn it to the right until it stops.`}
      </li>
      <li>
        <svg viewBox="0 0 96 96" aria-hidden="true">
          <Pipe />
          <rect x={40} y={41} width={48} height={14} rx={7} fill="#c5533c" opacity={0.25} />
          <g className="turning-lever">
            <rect x={40} y={41} width={48} height={14} rx={7} fill="#c5533c" />
          </g>
          <circle cx={48} cy={48} r={6} fill="#8f3a29" />
          <path className="turn-arrow" d="M80 63a36 36 0 0 1-17 17" />
          <path className="turn-arrow" d="M75 84H62V71" />
        </svg>
        {t`A lever: turn it until it’s across the pipe.`}
      </li>
    </ul>
  );
}

const Pipe = () => (
  <>
    <rect x={0} y={40} width={96} height={16} fill="#b7795a" />
    <rect x={8} y={36} width={8} height={24} rx={2} fill="#96604a" />
    <rect x={80} y={36} width={8} height={24} rx={2} fill="#96604a" />
  </>
);
