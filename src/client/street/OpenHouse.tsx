import type { ReactNode } from 'react';
import { unitWords } from '../../shared/buildings.ts';
import { localDate } from '../../shared/format.ts';
import type { House } from '../../shared/house.ts';
import { firstNamesOf } from '../../shared/letters.ts';
import { t } from '../../shared/translate.ts';
import type { Room } from '../inside.ts';
import { LitWindow } from '../ui/Icon.tsx';
import { Thing } from '../ui/Thing.tsx';
import './open-house.css';
import { Box, Shape } from './shapes.tsx';
import { mix } from './sky.ts';

/** With more units than this, the rooms are too small to tell apart. */
export const MOST_ROOMS = 9;
/** What somebody chooses to see what is about the house itself. */
export const ATTIC = 'attic';

const WIDTH = 400;
const LEFT = 38;
const INSIDE = 324;
const EAVES = 78;
const FLOOR = 104;
const BETWEEN = 8;
const HALL = 44;
const TRIM = '#f1ede3';

interface Spot {
  x: number;
  y: number;
  width: number;
}

/** Two units share a floor with a hall between them, three stand side by side, and more go up. */
function planOf(count: number): { spots: Spot[]; floors: number; hasHall: boolean } {
  const across = count === 1 ? 1 : count === 2 || count === 4 ? 2 : 3;
  const floors = Math.ceil(count / across);
  const gap = across === 2 ? HALL + 2 * BETWEEN : BETWEEN;
  const width = (INSIDE - gap * (across - 1)) / across;
  const spots = Array.from({ length: count }, (_, i) => ({
    x: LEFT + (i % across) * (width + gap),
    y: EAVES + BETWEEN + Math.floor(i / across) * (FLOOR + BETWEEN),
    width,
  }));
  return { spots, floors, hasHall: across === 2 };
}

const WALLS = ['#ecd2a0', '#f1d9a9', '#e6d0a6', '#eedcb8'];

function WindowAt({ x }: { x: number }) {
  return (
    <>
      <Box x={x - 3} y={33} width={30} height={34} fill={TRIM} />
      <Box x={x} y={36} width={24} height={28} fill="#4a5f8e" />
      <path d={`M${x + 12} 36v28M${x} 50h24`} stroke={TRIM} strokeWidth={2} />
    </>
  );
}

const Lamp = ({ x }: { x: number }) => (
  <>
    <path d={`M${x} 98V56`} stroke="#6f7a8c" strokeWidth={2} />
    <path d={`M${x - 9} 58l4-14H${x + 5}l4 14z`} fill="#c5533c" />
  </>
);

/** Everybody looks the same, because ypuf doesn't know how anybody looks and must never guess. */
function Somebody({ x }: { x: number }) {
  return (
    <g transform={`translate(${x} 98)`} fill="#46598a">
      <circle cx={0} cy={-49} r={7.5} />
      <path d="M-10-20v-9a10 10 0 0 1 20 0v9l-3 1V0H1v-18h-2V0h-6v-19z" />
    </g>
  );
}

const Sofa = () => (
  <>
    <WindowAt x={16} />
    <Box x={8} y={74} width={54} height={16} rx={4} fill="#4b71a8" />
    <Box x={4} y={82} width={62} height={12} rx={4} fill="#3f619a" />
    <path d="M9 94v4M61 94v4" stroke="#33415f" strokeWidth={4} />
    <Lamp x={98} />
  </>
);

const Kitchen = () => (
  <>
    <WindowAt x={26} />
    <Box x={4} y={70} width={66} height={6} fill="#8a92a3" />
    <Box x={4} y={76} width={66} height={22} fill="#7fa396" />
    <Box x={28} y={76} width={20} height={22} fill="#33415f" />
    <path d="M38 70V58h7v4" stroke="#8a92a3" strokeWidth={3} fill="none" />
  </>
);

const Armchair = () => (
  <>
    <WindowAt x={16} />
    <path d="M6 98V72a11 11 0 0 1 22 0v10h14v16z" fill="#7f9d6d" />
    <Lamp x={98} />
    <path d="M52 98c-3-9 4-12 11-10 8 1 11 6 9 10z" fill="#1a2036" />
  </>
);

const Table = () => (
  <>
    <WindowAt x={30} />
    <path d="M8 78h52M14 78v20M54 78v20" stroke="#a57f5c" strokeWidth={5} />
    <path d="M24 75h12l-2-9h-8z" fill="#c5533c" />
    <path d="M30 66c-7-3-8-9-5-13 4 2 5 6 5 9 0-5 3-8 7-9 1 6-2 10-7 13z" fill="#7f9d6d" />
  </>
);

const FURNITURE = [Sofa, Kitchen, Armchair, Table];

const Bare = () => (
  <>
    <WindowAt x={42} />
    <path d="M84 0v18" stroke="#6f7a8c" strokeWidth={1.5} />
    <circle cx={84} cy={22} r={4.5} fill="#fbf6e6" />
  </>
);

/** What broke, where somebody would trip over it. */
function Broken({ room: { broken }, x }: { room: Room; x: number }) {
  if (broken === null) return null;
  if (broken === 'other') return <InPlace x={x - 14} name="toolbox" />;
  return (
    <>
      <path d={`M${x - 18} 98c4-4 32-4 36 0z`} fill="#8fd0ee" />
      <path d={`M${x - 8} 86H${x + 8}l-2 12H${x - 6}z`} fill="#d9573f" />
      <ellipse className="drip" cx={x} cy={66} rx={2} ry={3} fill="#4fa8d8" />
    </>
  );
}

const InPlace = ({ x, name }: { x: number; name: 'toolbox' | 'envelope' }) => (
  <svg x={x} y={70} width={28} height={28} aria-hidden="true">
    <Thing name={name} size={28} />
  </svg>
);

interface RoomDrawingProps {
  room: Room;
  nth: number;
  width: number;
}

function RoomDrawing({ room, nth, width }: RoomDrawingProps) {
  const { lease, needs } = room;
  const isWide = width > 200;
  const First = lease ? (FURNITURE[nth % FURNITURE.length] ?? Sofa) : Bare;
  const middle = isWide ? width / 2 - 14 : 84;
  const people = Math.min(2, lease?.tenants.length ?? 0);
  const hasApplied = needs.some(({ kind }) => kind === 'application');
  return (
    <>
      <Box x={0} y={0} width={width} height={FLOOR} fill={WALLS[nth % WALLS.length]} />
      <ellipse className="room-glow" cx={width / 2} cy={34} rx={width / 2} ry={54} fill="url(#window-glow)" />
      <First />
      {isWide && <g transform={`translate(${width - 108} 0)`}>{lease ? <Kitchen /> : <WindowAt x={42} />}</g>}
      {people > 0 && <Somebody x={middle} />}
      {people > 1 && <Somebody x={middle + (isWide ? 26 : 20)} />}
      {hasApplied && <InPlace x={20} name="envelope" />}
      <Broken room={room} x={isWide ? width - 24 : 50} />
      <Box x={0} y={98} width={width} height={6} fill="#8d6a4c" />
      <Box className="room-dark" x={0} y={0} width={width} height={FLOOR} fill="#141d3a" />
    </>
  );
}

interface FrontlessProps {
  house: House;
  height: number;
  hasHall: boolean;
  children: ReactNode;
}

/** The house without its front wall. */
function Frontless({ house: { walls, roof, door }, height, hasHall, children }: FrontlessProps) {
  const gable = mix(walls, roof, 0.22);
  return (
    <svg className="open-house-drawing" viewBox={`0 0 ${WIDTH} ${height}`} aria-hidden="true">
      <g filter="url(#daylight)">
        <Shape
          points={[
            [6, EAVES],
            [60, 6],
            [340, 6],
            [394, EAVES],
          ]}
          fill={roof}
        />
        <Box x={28} y={EAVES - 4} width={344} height={height - EAVES + 4} fill={walls} />
        <Shape
          points={[
            [142, EAVES - 4],
            [200, 24],
            [258, EAVES - 4],
          ]}
          fill={gable}
        />
        <Shape
          points={[
            [130, EAVES - 2],
            [200, 12],
            [270, EAVES - 2],
            [254, EAVES - 2],
            [200, 28],
            [146, EAVES - 2],
          ]}
          fill={roof}
        />
        {hasHall && (
          <>
            <Box
              x={(WIDTH - HALL) / 2}
              y={EAVES + BETWEEN}
              width={HALL}
              height={height - EAVES - BETWEEN}
              fill={gable}
            />
            <Box x={186} y={height - 58} width={28} height={58} fill={TRIM} />
            <Box x={189} y={height - 55} width={22} height={55} fill={door} />
            <circle cx={207} cy={height - 28} r={1.8} fill="#e9c97a" />
          </>
        )}
      </g>
      {children}
    </svg>
  );
}

function peopleWords({ lease, next }: Room): string {
  if (lease) return firstNamesOf(lease.tenants);
  return next && next.startsOn > localDate(new Date()) ? t`${firstNamesOf(next.tenants)} soon` : t`Empty`;
}

interface OpenHouseProps {
  house: House;
  rooms: Room[];
  /** Something about the house itself needs the owner. */
  hasAttic: boolean;
  chosen: string;
  onChoose: (room: string) => void;
}

/** A house to look into. A lit room needs the owner, and every room says who lives there. */
export function OpenHouse({ house, rooms, hasAttic, chosen, onChoose }: OpenHouseProps) {
  const { spots, floors, hasHall } = planOf(rooms.length);
  const height = EAVES + BETWEEN + floors * (FLOOR + BETWEEN);
  const placed = rooms.flatMap((room, nth) => {
    const spot = spots[nth];
    return spot ? [{ room, nth, ...spot }] : [];
  });
  const share = (part: number, whole: number) => `${(100 * part) / whole}%`;
  return (
    <div className="open-house">
      <Frontless house={house} height={height} hasHall={hasHall}>
        {placed.map(({ room, nth, x, y, width }) => (
          <svg
            key={room.id}
            className={room.needs.length > 0 ? 'room-lit' : ''}
            x={x}
            y={y}
            width={width}
            height={FLOOR}
            aria-hidden="true"
          >
            <RoomDrawing room={room} nth={nth} width={width} />
          </svg>
        ))}
      </Frontless>
      {placed.map(({ room, x, y, width }) => (
        <button
          key={room.id}
          type="button"
          className="open-room"
          aria-pressed={chosen === room.id}
          onClick={() => onChoose(room.id)}
          style={{
            left: share(x, WIDTH),
            top: share(y, height),
            width: share(width, WIDTH),
            height: share(FLOOR, height),
          }}
        >
          <span className="room-tag">
            {room.needs.length > 0 && <LitWindow />}
            {room.name !== null && <span className="room-unit">{unitTag(room.name)}</span>}
            <span className="room-who">{peopleWords(room)}</span>
          </span>
        </button>
      ))}
      {hasAttic && (
        <button
          type="button"
          className="open-room attic"
          aria-pressed={chosen === ATTIC}
          onClick={() => onChoose(ATTIC)}
          style={{ left: '31%', width: '38%', top: share(24, height), height: share(EAVES - 26, height) }}
        >
          <span className="room-tag">
            <LitWindow />
            <span className="room-who">{t`The house`}</span>
          </span>
        </button>
      )}
    </div>
  );
}

/** A letter or a number says enough inside the house. */
const unitTag = (name: string): string => (unitWords(name) === name ? name : name.toUpperCase());
