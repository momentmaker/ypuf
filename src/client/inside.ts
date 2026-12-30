import type { Asked } from '../shared/home.ts';
import type { Lease, ListingDetail, Unit } from '../shared/records.ts';
import type { Repair } from '../shared/repairs.ts';
import { nextIn } from './answers.ts';
import { isRunning } from './rent.ts';

/** One home inside a house. */
export interface Room {
  /** The unit's id, or the same for every house that is one rental. */
  id: string;
  /** The unit's name. Null when the whole place is one rental. */
  name: string | null;
  /** The one that runs today. */
  lease: Lease | undefined;
  /** Somebody new who moves in later. */
  next: Lease | undefined;
  /** What needs the owner now. */
  needs: Asked[];
  /** What the open repair looks like. */
  broken: 'water' | 'other' | null;
}

export const WHOLE = 'whole';

const WATER = /leak|drip|water(?! heater)|sink|toilet|faucet|shower|pipe|drain|flood|漏水|水管/i;

interface Facts {
  units: Pick<Unit, 'id' | 'name'>[];
  leases: Lease[];
  repairs: Repair[];
  listings: Pick<ListingDetail, 'unitId' | 'status'>[];
  /** Only those of this house. */
  needs: Asked[];
  today: string;
}

/** Puts everything that ypuf knows into the room it belongs to. `rest` is about the house itself. */
export function insideOf({ units, leases, repairs, listings, needs, today }: Facts): {
  rooms: Room[];
  rest: Asked[];
} {
  const asking = needs.filter(({ waitsUntil }) => waitsUntil === null);
  const forRent = listings.filter(({ status }) => status !== 'closed');
  const isWhole = units.length === 0;

  const unitOf = (need: Asked): string | null => {
    if (need.kind === 'application') return forRent.length === 1 ? (forRent[0]?.unitId ?? null) : null;
    if (!('recordId' in need)) return null;
    const record = [...leases, ...repairs].find(({ id }) => id === need.recordId);
    return record?.unitId ?? null;
  };

  const rooms = (isWhole ? [null] : units).map((unit): Room => {
    const isHere = ({ unitId }: { unitId: string | null }) => isWhole || unitId === unit?.id;
    const own = leases.filter((lease) => isHere(lease) || lease.unitId === null);
    const open = repairs.filter((repair) => repair.status !== 'done' && isHere(repair));
    return {
      id: unit?.id ?? WHOLE,
      name: unit?.name ?? null,
      lease: own.find((lease) => isRunning(lease, today)),
      next: nextIn(own, today),
      needs: asking.filter((need) => isWhole || unitOf(need) === unit?.id),
      broken: open.length === 0 ? null : open.some(({ title }) => WATER.test(title)) ? 'water' : 'other',
    };
  });
  const inRooms = new Set(rooms.flatMap((room) => room.needs));
  return { rooms, rest: asking.filter((need) => !inRooms.has(need)) };
}
