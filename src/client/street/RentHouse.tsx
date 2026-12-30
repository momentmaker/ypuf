import { monthName, shortMonth } from '../../shared/format.ts';
import { type LeaseMonth, LOOKS } from '../months.ts';
import './rent-house.css';
import { FRONTS } from './scenes.tsx';
import { Box, Door } from './shapes.tsx';

const TRIM = '#f1ede3';
const BLIND = '#fbf3df';
const ACROSS = 48;
const DOWN = 64;
const CORNICE = 14;
const GROUND_FLOOR = 88;
const SIDES = 14;
const [GLASS_WIDTH, GLASS_HEIGHT] = [28, 34];
/** Drawn a little larger than its units, until the screen gets too narrow. */
const SCALE = 1.35;

/** Lit when the rent is late, with the blinds down until it's in, and halfway up when it came late. */
export function MonthWindow({ state }: { state: LeaseMonth['state'] }) {
  return (
    <g className={`month-window ${state}`}>
      <g filter="url(#daylight)">
        <Box x={-3} y={-3} width={GLASS_WIDTH + 6} height={GLASS_HEIGHT + 6} fill={TRIM} />
        <Box x={0} y={0} width={GLASS_WIDTH} height={GLASS_HEIGHT} fill="#4a5f8e" />
        {state === 'open' && <Blind height={GLASS_HEIGHT} />}
        {state === 'paid_late' && <Blind height={GLASS_HEIGHT / 2} />}
      </g>
      <g className="month-light">
        <ellipse
          cx={GLASS_WIDTH / 2}
          cy={GLASS_HEIGHT / 2}
          rx={GLASS_WIDTH}
          ry={GLASS_HEIGHT}
          fill="url(#window-glow)"
        />
        <Box x={0} y={0} width={GLASS_WIDTH} height={GLASS_HEIGHT} fill="#ffd27a" />
      </g>
      {state !== 'open' && (
        <path
          d={`M${GLASS_WIDTH / 2} 0v${GLASS_HEIGHT}M0 ${GLASS_HEIGHT / 2}h${GLASS_WIDTH}`}
          stroke={TRIM}
          strokeWidth={2}
          filter="url(#daylight)"
        />
      )}
    </g>
  );
}

const Blind = ({ height }: { height: number }) => (
  <>
    <Box x={0} y={0} width={GLASS_WIDTH} height={height} fill={BLIND} />
    <Box x={0} y={height - 3} width={GLASS_WIDTH} height={3} fill="#b9a98a" />
  </>
);

interface RentHouseProps {
  months: LeaseMonth[];
  /** Which of all front doors it is. Null once nobody lives behind it. */
  nth: number | null;
  isLate: boolean;
  chosen: string | null;
  onChoose: (on: string) => void;
}

/** The tenant's own front door, with a window for each month of the lease above it. */
export function RentHouse({ months, nth, isLate, chosen, onChoose }: RentHouseProps) {
  const columns = months.length <= 4 ? Math.max(3, months.length) : Math.ceil(months.length / 2);
  const rows = Math.ceil(months.length / columns);
  const width = columns * ACROSS + 2 * SIDES;
  const height = CORNICE + rows * DOWN + GROUND_FLOOR;
  const { wall, door } = FRONTS[(nth ?? 0) % FRONTS.length] ?? { wall: '#d9cdb8', door: '#8f3f36' };
  const placed = months.map((month, i) => ({
    month,
    x: SIDES + (i % columns) * ACROSS,
    y: CORNICE + Math.floor(i / columns) * DOWN,
  }));
  const share = (part: number, whole: number) => `${(100 * part) / whole}%`;
  return (
    <div className="rent-house" style={{ width: width * SCALE }}>
      <svg
        viewBox={`0 0 ${width} ${height}`}
        className={`${isLate ? 'is-late' : ''} ${nth === null ? 'is-empty' : ''}`}
        aria-hidden="true"
      >
        <g filter="url(#daylight)">
          <Box x={0} y={4} width={width} height={height - 4} fill={wall} />
          <Box x={-4} y={0} width={width + 8} height={8} fill={TRIM} />
          <g transform={`translate(${width / 2 - 25 * 1.2} ${height}) scale(1.2)`}>
            <Door x={13} height={46} color={door} trim={TRIM} />
            <Box x={5} y={-3} width={40} height={3} fill="#d5cdbd" />
          </g>
        </g>
        <g transform={`translate(${width / 2 - 25 * 1.2} ${height}) scale(1.2)`}>
          <Box x={22} y={-60} width={6} height={7} rx={1.5} fill="#5d6880" />
          <g className="month-light">
            <ellipse cx={25} cy={-56} rx={30} ry={26} fill="url(#window-glow)" />
            <Box x={22} y={-60} width={6} height={7} rx={1.5} fill="#ffd27a" />
            <path d="M8 0h34l12 14H-4z" fill="url(#light-on-ground)" />
          </g>
        </g>
        {placed.map(({ month, x, y }) => (
          <g key={month.on} transform={`translate(${x + (ACROSS - GLASS_WIDTH) / 2} ${y + 6})`}>
            <MonthWindow state={month.state} />
          </g>
        ))}
      </svg>
      {placed.map(({ month: { on, state }, x, y }) => (
        <button
          key={on}
          type="button"
          className="rent-window"
          aria-pressed={chosen === on}
          aria-label={`${monthName(on)} ${on.slice(0, 4)}: ${LOOKS[state]}`}
          onClick={() => onChoose(on)}
          style={{
            left: share(x, width),
            top: share(y, height),
            width: share(ACROSS, width),
            height: share(DOWN, height),
          }}
        >
          <span>{shortMonth(on)}</span>
        </button>
      ))}
    </div>
  );
}
