import type { Trees } from '../../shared/house.ts';
import { scatter } from './scatter.ts';
import { Box, type Drawing } from './shapes.tsx';
import type { Season } from './sky.ts';

function Oak() {
  return (
    <g transform="translate(-138 0)">
      <path
        d="M-7 0C-4-26-9-44-26-62l7-3c9 9 14 16 17 26 1-16 2-30 0-44h8c-1 18 0 30 2 42 5-10 12-17 22-23l5 5C16-44 6-26 9 0z"
        fill="#6b5647"
      />
      <path
        d="M-62-62c-22-6-20-34 2-37-4-24 26-36 40-20 8-20 42-20 48 1 20-11 42 7 34 26 20 5 18 33-4 34-12 14-32 11-40 2-12 12-32 12-42 0-10 9-30 8-38-6z"
        fill="#7d9a6c"
      />
      <path
        d="M-50-98c2-14 18-22 30-14 8-14 30-14 38 0-14-4-22 0-26 8-10-6-28-6-42 6z"
        fill="#fff"
        opacity={0.12}
      />
    </g>
  );
}

function Cypress() {
  const outline = 'M0 0c-17-45-13-112 0-150C13-112 17-45 0 0z';
  return (
    <g fill="#4c6b52">
      <path transform="translate(-118 0)" d={outline} />
      <path transform="translate(-92 0) scale(.78)" d={outline} />
    </g>
  );
}

function Pine() {
  return (
    <g transform="translate(-122 0)">
      <rect x={-4} y={-26} width={8} height={26} fill="#6b5647" />
      <path d="M-34-20 0-84l34 64z" fill="#4f7259" />
      <path d="M-28-58 0-118l28 60z" fill="#587d62" />
      <path d="M-20-94 0-146l20 52z" fill="#63896c" />
    </g>
  );
}

function Palm() {
  return (
    <g transform="translate(-122 0)">
      <path d="M-5 0c5-42 3-82 9-124h6c-4 42-2 84-5 124z" fill="#927a5f" />
      <g fill="#6f9560">
        <path d="M7-124c-14-18-34-20-48-6 18-4 32-2 48 6z" />
        <path d="M7-124c14-18 34-20 48-6-18-4-32-2-48 6z" />
        <path d="M7-124c-20-6-38 4-42 24 12-14 26-20 42-24z" />
        <path d="M7-124c20-6 38 4 42 24-12-14-26-20-42-24z" />
        <path d="M7-124c-8-20-2-34 12-42-4 16-6 28-12 42z" />
      </g>
    </g>
  );
}

function CrapeMyrtle() {
  return (
    <g transform="translate(-124 0)">
      <path
        d="M-2 0C-6-24-14-40-22-56M0 0c0-26 2-42 0-64M2 0c4-24 12-38 21-52"
        stroke="#9a7f6b"
        strokeWidth={4}
        fill="none"
      />
      <path
        d="M-40-56c-12-12-2-32 14-32 4-16 26-22 36-10 16-6 32 8 27 23 10 12 0 28-15 26-12 9-26 8-33 0-10 6-24 4-29-7z"
        fill="#c9688f"
      />
      <path
        d="M-28-74c4-10 14-14 22-10 6-10 20-12 27-4-10 0-16 3-20 10-10-4-20-3-29 4z"
        fill="#fff"
        opacity={0.2}
      />
    </g>
  );
}

function Agave() {
  const leaves = [-64, -42, -20, 0, 20, 42, 64];
  return (
    <g transform="translate(-122 2)" fill="#7f9f94">
      {leaves.map((turn) => (
        <path key={turn} transform={`rotate(${turn})`} d="M-6 0C-8-16-3-30 0-40 3-30 8-16 6 0z" />
      ))}
      <path d="M22 2c-3-14 3-26 12-26s13 12 10 26z" fill="#6f9560" />
      <path d="M30-22c-6-12 0-20 8-19s10 12 3 19z" fill="#7da36b" />
    </g>
  );
}

/** Open in the middle, for the path to the door. */
export function PicketFence() {
  const pickets = Array.from({ length: 26 }, (_, i) => -128 + i * 10).filter((x) => Math.abs(x + 3) > 24);
  return (
    <g fill="#fbf9f3">
      <Box x={-130} y={-12} width={104} height={3} />
      <Box x={20} y={-12} width={106} height={3} />
      {pickets.map((x) => (
        <path key={x} d={`M${x} 6v-24l2.500-3 2.500 3v24z`} />
      ))}
    </g>
  );
}

const TREE: Record<Trees, () => React.ReactNode> = {
  oak: Oak,
  cypress: Cypress,
  pine: Pine,
  palm: Palm,
  crape_myrtle: CrapeMyrtle,
  agave: Agave,
  none: () => null,
};

export function Tree({ kind }: { kind: Trees }) {
  const Kind = TREE[kind];
  return <Kind />;
}

export function Bush({ x, fill }: { x: number; fill: string }) {
  return <path d={`M${x - 15} 0c-4-10 4-17 11-14 4-7 15-6 17 1 8-1 11 8 6 13z`} fill={fill} />;
}

const BULBS = ['#ff6b5e', '#ffd27a', '#6fd8a0', '#7fb8ff'];
const PIXELS_BETWEEN_BULBS = 13;

function DecemberLights({ eaves }: Pick<Drawing, 'eaves'>) {
  const isLast = (i: number) => i === eaves.length - 2;
  const bulbs = eaves.slice(1).flatMap(([toX, toY], i) => {
    const [fromX, fromY] = eaves[i] ?? [toX, toY];
    const steps = Math.round(Math.hypot(toX - fromX, toY - fromY) / PIXELS_BETWEEN_BULBS);
    return Array.from({ length: isLast(i) ? steps + 1 : steps }, (_, step) => ({
      x: fromX + ((toX - fromX) * step) / steps,
      y: fromY + ((toY - fromY) * step) / steps + 3,
    }));
  });
  return (
    <g className="bulbs">
      {bulbs.map(({ x, y }, i) => (
        <g key={`${x},${y}`} fill={BULBS[i % BULBS.length]}>
          <circle cx={x} cy={y} r={5.5} opacity={0.2} />
          <circle cx={x} cy={y} r={2} />
        </g>
      ))}
    </g>
  );
}

/** Hang from the same edges as December lights. */
export function Icicles({ eaves }: Pick<Drawing, 'eaves'>) {
  const icicles = eaves.slice(1).flatMap(([toX, toY], i) => {
    const [fromX, fromY] = eaves[i] ?? [toX, toY];
    const count = Math.round(Math.hypot(toX - fromX, toY - fromY) / 8);
    return Array.from({ length: count }, (_, step) => {
      const share = (step + 0.5) / count;
      const [x, y] = [fromX + (toX - fromX) * share, fromY + (toY - fromY) * share];
      return { x, y: y + 2, length: 6 + 11 * scatter(i * 31 + step) };
    });
  });
  return (
    <g fill="#e6f4ff" opacity={0.92}>
      {icicles.map(({ x, y, length }) => (
        <path key={`${x},${y}`} d={`M${x - 2.2} ${y}h4.400L${x} ${y + length}z`} />
      ))}
    </g>
  );
}

function Bluebonnets() {
  const flowers = Array.from({ length: 40 }, (_, i) => ({
    x: ([-116, -62, 54, 108][i % 4] ?? 0) + ((i * 37) % 47) - 23,
    y: 10 + ((i * 11) % 12),
    size: 0.8 + (i % 4) * 0.1,
    fill: ['#4a66d8', '#6d86f5', '#3f56c4'][i % 3],
  }));
  return flowers.map(({ x, y, size, fill }) => (
    <g key={`${x},${y}`} transform={`translate(${x} ${y}) scale(${size})`}>
      <path d="M0 0v-6M-3 0l1.5-5M3 0l-1.5-5" stroke="#6fa062" strokeWidth={1.1} fill="none" />
      <path d="M0-17c2.4 3 3.6 7 3 12H-3c-.6-5 .6-9 3-12z" fill={fill} />
      <path
        d="M0-18.500c1.300 1.400 1.700 2.900 1.500 4.200h-3c-.2-1.300.2-2.800 1.500-4.200z"
        fill="#f7f5ff"
      />
    </g>
  ));
}

function Pumpkins() {
  const pumpkins: [x: number, radius: number][] = [
    [-26, 7],
    [22, 9],
    [33, 6],
  ];
  return pumpkins.map(([x, radius]) => (
    <g key={x}>
      <ellipse cx={x} cy={-radius * 0.8} rx={radius} ry={radius * 0.8} fill="#e8822f" />
      <ellipse cx={x} cy={-radius * 0.8} rx={radius * 0.42} ry={radius * 0.8} fill="#f29a47" />
      <path d={`M${x} ${-radius * 1.6}v-3`} stroke="#4e6b3a" strokeWidth={2} />
    </g>
  ));
}

function Fireflies() {
  return (
    <g className="fireflies">
      {[0, 1, 2].map((i) => (
        <circle
          key={i}
          style={{ animationDelay: `${-i * 2.1}s` }}
          cx={-90 + i * 85}
          cy={-14 - i * 13}
          r={1.8}
          fill="#eaff9a"
        />
      ))}
    </g>
  );
}

/** Things that take the color of the light around them. */
export function SeasonOnGround({ season }: { season: Season }) {
  if (season === 'bluebonnets') return <Bluebonnets />;
  if (season === 'pumpkins') return <Pumpkins />;
  return null;
}

/** Things that make their own light. */
export function SeasonGlow({ season, eaves }: { season: Season; eaves: Drawing['eaves'] }) {
  if (season === 'lights') return <DecemberLights eaves={eaves} />;
  if (season === 'fireflies') return <Fireflies />;
  return null;
}
