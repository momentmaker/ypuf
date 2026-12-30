import type { ReactNode } from 'react';
import { Gliding, MAILBOX } from '../ui/Gliding.tsx';
import { MailboxOnLot } from './Lot.tsx';
import { Van, YardSign } from './outside.tsx';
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

function Paper({ x, y, turn, length = 24 }: { x: number; y: number; turn: number; length?: number }) {
  return (
    <g transform={`translate(${x} ${y}) rotate(${turn})`}>
      <path d={`M-6 0h12v${length}l-2-2-2 2-2-2-2 2-2-2-2 2z`} fill="#fbfaf5" />
      <path d="M-3.500 4h7M-3.500 8h5M-3.500 12h7" stroke="#9aa5b8" strokeWidth={1.2} />
    </g>
  );
}

/** Receipts all over the picnic table, and a mug to hold them down. */
export function TableOfReceipts() {
  return (
    <SceneOnStrip>
      <Daylit>
        <path d="M-66-44-88 0M66-44 88 0M-50-44-28 0M50-44 28 0" stroke="#8d6a4c" strokeWidth={7} />
        <Box x={-104} y={-26} width={208} height={6} rx={2} fill="#a57f5c" />
        <Box x={-92} y={-52} width={184} height={8} rx={2} fill="#b98f69" />
        <Box x={-92} y={-46} width={184} height={2} fill="#000" opacity={0.14} />
        <Paper x={-70} y={-52} turn={6} length={30} />
        <Paper x={-20} y={-51} turn={-8} length={22} />
        <Paper x={62} y={-52} turn={4} length={34} />
        <g transform="translate(-44 -52)">
          <path d="M-14 0-11-5H12l3 5z" fill="#fbfaf5" />
          <path d="M-12-5-8-10H14l-3 5z" fill="#eef0ec" />
          <path d="M-13-10-9-14H9l3 4z" fill="#fbfaf5" />
          <path d="M-8-14h13v-13H-8z" fill="#c5533c" />
          <path d="M5-24h3a4 4 0 0 1 0 8H5" stroke="#c5533c" strokeWidth={2.4} fill="none" />
        </g>
        <g transform="translate(16 -52)">
          <path d="M-12 0-9-20H9l3 20z" fill="#33415f" />
          <Box x={-7} y={-17} width={14} height={5} fill="#b9d8c4" />
          <path d="M-7-8H7M-8-4H8" stroke="#c3cfea" strokeWidth={2} strokeDasharray="3 2" />
          <path d="M-5-20c-2-10 2-17 9-22 2 8 1 15-1 22z" fill="#fbfaf5" />
        </g>
        <path d="M74-52v-22h6l3 4 3-4h6v22z" fill="#c9a57c" />
        <path d="M77-74l4-8 5 8" fill="#fbfaf5" />
      </Daylit>
    </SceneOnStrip>
  );
}

/** Tools out, and the bucket from under the sink. The van is only there on the day of a visit. */
export function ToolsOnLawn({ hasVisit }: { hasVisit: boolean }) {
  return (
    <SceneOnStrip>
      <Daylit>
        <path d="M-116 0-98-88M-72 0-90-88" stroke="#d8a23c" strokeWidth={5} strokeLinecap="round" />
        <path d="M-112-20h36M-108-40h28M-104-60h20" stroke="#d8a23c" strokeWidth={4} />
        <Box x={-104} y={-93} width={20} height={7} rx={2} fill="#b7832a" />
        <g transform="translate(-30 0)">
          <path d="M-14-26-20-52" stroke="#a57f5c" strokeWidth={4} strokeLinecap="round" />
          <path d="M-29-52l17-6 2 7-16 5z" fill="#6f7a8c" />
          <path d="M6-24 14-50" stroke="#a9b1c0" strokeWidth={4.5} strokeLinecap="round" />
          <path d="M9-56a8 8 0 1 1 11 4l-3-6-4-1z" fill="#a9b1c0" />
          <Box x={-30} y={-26} width={60} height={26} rx={3} fill="#c5533c" />
          <Box x={-32} y={-29} width={64} height={7} rx={2} fill="#9f3f2c" />
          <Box x={-5} y={-22} width={10} height={7} rx={1.5} fill="#e9c97a" />
        </g>
        {hasVisit ? (
          <g transform="translate(20 -25)">
            <Van />
          </g>
        ) : (
          <g transform="translate(40 0)">
            <path d="M-15-26c0-18 30-18 30 0" stroke="#a9b1c0" strokeWidth={2} fill="none" />
            <path d="M-16-26h32L12 0h-24z" fill="#d9573f" />
            <ellipse cx={0} cy={-26} rx={16} ry={4} fill="#8fd0ee" />
          </g>
        )}
      </Daylit>
    </SceneOnStrip>
  );
}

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

const FRONTS = [
  { wall: '#a8604e', door: '#28486b' },
  { wall: '#d9cdb8', door: '#8f3f36' },
  { wall: '#8ea68b', door: '#e0a63a' },
  { wall: '#c98a72', door: '#2f7f86' },
  { wall: '#b7bfca', door: '#c5533c' },
  { wall: '#dcc79c', door: '#3f6f5f' },
];
const FRONT = 50;

export interface Porch {
  id: string;
  isLate: boolean;
}

/** One front of a row, 50 wide, with its left corner at x = 0. */
export function Front({ nth, isLit }: { nth: number; isLit: boolean }) {
  const { wall, door } = FRONTS[nth % FRONTS.length] ?? { wall: '#d9cdb8', door: '#8f3f36' };
  const height = 72 + (nth % 2) * 8;
  return (
    <>
      <Daylit>
        <Box x={0} y={-height} width={FRONT} height={height} fill={wall} />
        <Box x={-1} y={-height - 4} width={FRONT + 2} height={6} fill="#f1ede3" />
        <Door x={13} height={46} color={door} trim="#f1ede3" />
        <Box x={5} y={-3} width={40} height={3} fill="#d5cdbd" />
      </Daylit>
      {isLit && <ellipse cx={25} cy={-58} rx={30} ry={26} fill="url(#window-glow)" />}
      <Box x={22} y={-62} width={6} height={7} rx={1.5} fill={isLit ? '#ffd27a' : '#5d6880'} />
      {isLit && <path d="M8 0h34l12 14H-4z" fill="url(#light-on-ground)" />}
    </>
  );
}

/** A front door for every lease. The porch light is on where rent is late. */
export function FrontDoors({ porches }: { porches: Porch[] }) {
  const shown = porches.toSorted((a, b) => Number(b.isLate) - Number(a.isLate)).slice(0, FRONTS.length);
  const left = 150 - shown.length * FRONT;
  return (
    <SceneOnStrip>
      {shown.map(({ id, isLate }, i) => (
        <g key={id} transform={`translate(${left + i * FRONT} 0)`}>
          <Front nth={i} isLit={isLate} />
        </g>
      ))}
    </SceneOnStrip>
  );
}

export function SignOnLawn() {
  return (
    <SceneOnStrip>
      <Daylit>
        <g transform="translate(140 0) scale(1.5)">
          <g transform="translate(0 -20)">
            <YardSign />
          </g>
        </g>
        <path d="M40 0c-6-14 6-24 16-20 6-10 22-8 25 2 12-2 16 11 8 18z" fill="#7f9d6d" />
      </Daylit>
    </SceneOnStrip>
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
