import type { HomeProperty } from '../../shared/home.ts';
import { houseOf } from '../properties.ts';
import { HouseOnLot } from '../street/Lot.tsx';
import './house-mini.css';

/** Which homes a row is about. Their names have to stand beside them. */
export function HouseMinis({ homes }: { homes: HomeProperty[] }) {
  return (
    <span className="house-minis off">
      {homes.map((home) => (
        <HouseOnLot key={home.id} house={{ ...houseOf(home), trees: 'none' }} />
      ))}
    </span>
  );
}
