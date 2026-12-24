/** Fewer than this look lost on the hill. */
const FEWEST_BEHIND = 3;

interface Room {
  /** How many houses fit up front. */
  room: number;
  /** Houses that stay where they are, because the owner just did something there. */
  stay: ReadonlySet<string>;
}

/** Splits a long street: whoever needs something is up front, and the rest sleep on the hill. */
export function settle<Home extends { id: string; needs: unknown[] }>(
  homes: Home[],
  { room, stay }: Room,
): { front: Home[]; behind: Home[] } {
  const isFront = ({ id, needs }: Home, i: number) => needs.length > 0 || stay.has(id) || i < room;
  const front = homes.filter(isFront);
  const behind = homes.filter((home, i) => !isFront(home, i));
  return behind.length < FEWEST_BEHIND ? { front: homes, behind: [] } : { front, behind };
}
