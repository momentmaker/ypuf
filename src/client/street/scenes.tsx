import { Fragment, type ReactNode } from 'react';
import { Gliding, MAILBOX } from '../ui/Gliding.tsx';
import { MailboxOnLot } from './Lot.tsx';
import { Box, Door } from './shapes.tsx';

/** One thing standing on the horizon of a page. Drawn in daylight colors, on the ground at y = 0. */
function SceneOnStrip({ children }: { children: ReactNode }) {
  return (
    <svg className="strip-scene" viewBox="-160 -112 320 126" aria-hidden="true">
      {children}
    </svg>
  );
}

const Daylit = ({ children }: { children: ReactNode }) => <g filter="url(#daylight)">{children}</g>;

const COLUMNS = [-46, -28, -10, 8, 26, 44];

/** A courthouse like the ones on Texas squares. */
export function Courthouse() {
  return (
    <SceneOnStrip>
      <Daylit>
        <Box x={-1} y={-122} width={1.6} height={16} fill="#6f7a8c" />
        <path d="M0.600-122h13l-3 4 3 4h-13z" fill="#c5533c" />
        <path d="M-15-80c0-34 30-34 30 0z" fill="#7fa396" />
        <path d="M-4-80c0-30 2-32 4-32s4 2 4 32z" fill="#fff" opacity={0.16} />
        <Box x={-18} y={-84} width={36} height={12} fill="#e6d9bd" />
        <path d="M-12-72v-9M-4-72v-9M4-72v-9M12-72v-9" stroke="#b7a684" strokeWidth={2} />
        <Box x={-104} y={-56} width={208} height={50} fill="#dccdac" />
        <Box x={-107} y={-61} width={214} height={6} fill="#efe5cf" />
        {[-96, -78, 66, 84].map((x) => (
          <g key={x}>
            <Box x={x - 1.5} y={-51.5} width={15} height={19} fill="#efe5cf" />
            <Box x={x} y={-50} width={12} height={16} fill="#4d6a86" />
            <Box x={x} y={-27} width={12} height={15} fill="#4d6a86" />
          </g>
        ))}
        <path d="M-60-56 0-76l60 20z" fill="#efe5cf" />
        <path d="M-44-58 0-72l44 14z" fill="#dccdac" />
        <Box x={-56} y={-57} width={112} height={51} fill="#c4b28d" />
        <Box x={-8} y={-32} width={16} height={26} fill="#7b5a41" />
        {COLUMNS.map((x) => (
          <g key={x} fill="#f3ead6">
            <Box x={x - 3} y={-53} width={7} height={46} />
            <Box x={x - 4.5} y={-56} width={10} height={4} />
            <Box x={x - 4.5} y={-9} width={10} height={4} />
          </g>
        ))}
        <Box x={-62} y={-6} width={124} height={3} fill="#efe5cf" />
        <Box x={-68} y={-3} width={136} height={4} fill="#dccdac" />
      </Daylit>
    </SceneOnStrip>
  );
}

export const FRONTS = [
  { wall: '#a8604e', door: '#28486b' },
  { wall: '#d9cdb8', door: '#8f3f36' },
  { wall: '#8ea68b', door: '#e0a63a' },
  { wall: '#c98a72', door: '#2f7f86' },
  { wall: '#b7bfca', door: '#c5533c' },
  { wall: '#dcc79c', door: '#3f6f5f' },
];
const FRONT = 50;

interface FrontProps {
  nth: number;
  isLit: boolean;
  /** In a list, and not under the sky, whose light changes with the hour. */
  isOnPage?: boolean;
}

/** One front of a row, 50 wide, with its left corner at x = 0. */
export function Front({ nth, isLit, isOnPage = false }: FrontProps) {
  const Light = isOnPage ? Fragment : Daylit;
  const { wall, door } = FRONTS[nth % FRONTS.length] ?? { wall: '#d9cdb8', door: '#8f3f36' };
  const height = 72 + (nth % 2) * 8;
  return (
    <>
      <Light>
        <Box x={0} y={-height} width={FRONT} height={height} fill={wall} />
        <Box x={-1} y={-height - 4} width={FRONT + 2} height={6} fill="#f1ede3" />
        <Door x={13} height={46} color={door} trim="#f1ede3" />
        <Box x={5} y={-3} width={40} height={3} fill="#d5cdbd" />
      </Light>
      <Box x={22} y={-62} width={6} height={7} rx={1.5} fill="#5d6880" />
      <g className={isLit ? 'porch-light' : 'porch-light is-off'}>
        <ellipse cx={25} cy={-58} rx={30} ry={26} fill="url(#window-glow)" />
        <Box x={22} y={-62} width={6} height={7} rx={1.5} fill="#ffd27a" />
        <path d="M8 0h34l12 14H-4z" fill="url(#light-on-ground)" />
      </g>
    </>
  );
}

/** In the same frame as on the street, so it can come from there. */
export function MailboxOnStrip({ isEmpty }: { isEmpty: boolean }) {
  return (
    <div className={`strip-mailbox ${isEmpty ? 'off asleep' : ''}`}>
      <Gliding id={MAILBOX}>
        <MailboxOnLot />
      </Gliding>
    </div>
  );
}
