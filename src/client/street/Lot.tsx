import { memo } from 'react';
import type { House } from '../../shared/house.ts';
import type { Outside } from '../../shared/outside.ts';
import { BUILDINGS } from './buildings.tsx';
import { Bush, Icicles, PicketFence, SeasonGlow, SeasonOnGround, Tree } from './nature.tsx';
import { OutsideHouse } from './outside.tsx';
import { Box, PaneByDay, PaneLit, WallsOf } from './shapes.tsx';
import type { Season } from './sky.ts';

interface HouseOnLotProps {
  house: House;
  season?: Season;
  className?: string;
  outside?: Outside[];
  hasIcicles?: boolean;
}

/** Drawn in daylight colors. The filter then follows the real light. */
function Unlit({ house, season }: { house: House; season: Season }) {
  const { behind, panes, inFront, trim } = BUILDINGS[house.style](house);
  return (
    <g filter="url(#daylight)">
      <Tree kind={house.trees} />
      <WallsOf value={house.siding ?? 'boards'}>{behind}</WallsOf>
      {panes.map((pane) => (
        <PaneByDay key={`${pane.x},${pane.y}`} pane={pane} trim={trim} />
      ))}
      {inFront}
      {house.style !== 'land' && (
        <>
          <Bush x={-88} fill="#7f9d6d" />
          <Bush x={house.style === 'modern' ? -60 : 88} fill="#8fae7a" />
        </>
      )}
      {house.hasFence && <PicketFence />}
      <SeasonOnGround season={season} />
    </g>
  );
}

/** A house where nothing needs anyone, to put in a larger picture. */
export function HouseDrawing({ house, season }: { house: House; season: Season }) {
  return (
    <>
      <Unlit house={house} season={season} />
      <SeasonGlow season={season} eaves={BUILDINGS[house.style](house).eaves} />
    </>
  );
}

const NOTHING: Outside[] = [];

export const HouseOnLot = memo(function HouseOnLot({
  house,
  season = null,
  className,
  outside = NOTHING,
  hasIcicles = false,
}: HouseOnLotProps) {
  const { panes, pools, eaves } = BUILDINGS[house.style](house);
  return (
    <svg viewBox="-135 -230 270 264" className={className} aria-hidden="true">
      <Unlit house={house} season={season} />
      {pools.map(([x, width]) => (
        <path
          key={x}
          className="pool"
          d={`M${x} 0H${x + width}l24 32H${x - 24}z`}
          fill="url(#light-on-ground)"
        />
      ))}
      {panes.map((pane, i) => (
        <PaneLit key={`${pane.x},${pane.y}`} pane={pane} order={i} />
      ))}
      {hasIcicles && <Icicles eaves={eaves} />}
      <SeasonGlow season={season} eaves={eaves} />
      {outside.length > 0 && (
        <g filter="url(#daylight)">
          <OutsideHouse outside={outside} />
        </g>
      )}
    </svg>
  );
});

function Mailbox() {
  return (
    <g filter="url(#daylight)">
      <Box x={-30} y={-34} width={5} height={34} fill="#8a7a68" />
      <path d="M-48-33v-14a11 11 0 0 1 11-11h27v25z" fill="#eef1f6" />
      <path d="M-48-33v-14a11 11 0 0 1 22 0v14z" fill="#cdd5e2" />
    </g>
  );
}

const CAT = { fill: '#1a2036', stroke: '#b9c8ee', strokeOpacity: 0.55, strokeWidth: 0.7 };

function CurledUp() {
  return (
    <>
      <path d="M-10 0c-4-11 6-16 15-14 11 1 16 9 13 14z" />
      <path d="M-13-1c-2-5 0-9 0-11l4 3h4l4-3c1 4 1 8-1 11z" />
    </>
  );
}

/** No mail, and the cat sleeps next to it. For a picture that has no stylesheet. */
export function MailboxAsleep() {
  return (
    <>
      <Mailbox />
      <g transform="translate(18 0)" {...CAT}>
        <CurledUp />
      </g>
    </>
  );
}

export function MailboxWithCat() {
  return (
    <>
      <Mailbox />
      <g className="flag" fill="#ff6f55">
        <Box x={-16} y={-76} width={4} height={28} />
        <Box x={-16} y={-76} width={15} height={10} />
      </g>
      <g transform="translate(18 0)">
        <Cat />
      </g>
    </>
  );
}

export function MailboxOnLot() {
  return (
    <svg viewBox="-65 -230 130 264" aria-hidden="true">
      <MailboxWithCat />
    </svg>
  );
}

/** The cat without its mailbox, for a street where nobody lives yet. */
export function CatOnLawn() {
  return (
    <svg className="cat-on-lawn" viewBox="-16 -34 44 36" aria-hidden="true">
      <Cat />
    </svg>
  );
}

function Cat() {
  return (
    <g {...CAT}>
      <g className="cat-awake">
        <path
          className="tail"
          d="M13-3c9 2 14-4 11-12"
          fill="none"
          stroke="#1a2036"
          strokeOpacity={1}
          strokeWidth={3.4}
          strokeLinecap="round"
        />
        <path d="M-4 0c-2-8 0-15 5-19 8 1 16 9 14 19z" />
        <path d="M-6-20c-1-4 0-8 0-11l5 3h4l5-3c1 4 1 8 0 11-2 5-11 6-14 0z" />
        <circle cx={-1.6} cy={-22} r={1.1} fill="#ffd27a" />
        <circle cx={3.6} cy={-22} r={1.1} fill="#ffd27a" />
      </g>
      <g className="cat-asleep">
        <CurledUp />
      </g>
    </g>
  );
}

export function EmptyLot() {
  return (
    <svg viewBox="-65 -230 130 264" aria-hidden="true">
      <g filter="url(#daylight)">
        <path d="M-60 3c26-13 88-15 120 0z" fill="#7f9d6d" />
        <Box x={-34} y={-84} width={6} height={84} fill="#f1ede3" />
        <Box x={-34} y={-84} width={62} height={6} fill="#f1ede3" />
        <Box x={-22} y={-72} width={46} height={38} fill="#f1ede3" />
        <path d="M-7-53H9M1-61v16" stroke="#33415f" strokeWidth={4} strokeLinecap="round" />
        <path d="M-14-78v6M16-78v6" stroke="#8a7a68" strokeWidth={2} />
      </g>
    </svg>
  );
}

/** The paint every drawing shares. It has to be on the page once. */
export function LightPaints({ ambient }: { ambient: number[] }) {
  return (
    <svg width={0} height={0} className="paints" aria-hidden="true">
      <Paints ambient={ambient} />
    </svg>
  );
}

export function Paints({ ambient }: { ambient: number[] }) {
  const [red = 1, green = 1, blue = 1] = ambient;
  return (
    <defs>
      <filter id="daylight" colorInterpolationFilters="sRGB" x="-20%" y="-10%" width="140%" height="130%">
        <feColorMatrix values={`${red} 0 0 0 0 0 ${green} 0 0 0 0 0 ${blue} 0 0 0 0 0 1 0`} />
      </filter>
      <linearGradient id="lamplight" x2="0" y2="1">
        <stop stopColor="#ffe6ab" />
        <stop offset="1" stopColor="#ffc25a" />
      </linearGradient>
      <radialGradient id="window-glow">
        <stop stopColor="#ffb84d" stopOpacity={0.62} />
        <stop offset=".45" stopColor="#ffab45" stopOpacity={0.22} />
        <stop offset="1" stopColor="#ffab45" stopOpacity={0} />
      </radialGradient>
      <radialGradient id="sun-glow">
        <stop stopColor="#fff1c4" stopOpacity={0.75} />
        <stop offset=".3" stopColor="#fff3d9" stopOpacity={0.3} />
        <stop offset="1" stopColor="#ffffff" stopOpacity={0} />
      </radialGradient>
      <linearGradient id="light-on-ground" x2="0" y2="1">
        <stop stopColor="#e89a4e" stopOpacity={0.62} />
        <stop offset="1" stopColor="#c0743c" stopOpacity={0} />
      </linearGradient>
    </defs>
  );
}
