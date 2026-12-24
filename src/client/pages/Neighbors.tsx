import type { House } from '../../shared/house.ts';
import { HouseOnLot } from '../street/Lot.tsx';
import { useSky } from '../street/SkyProvider.tsx';

export const NEIGHBORS: House[] = [
  { style: 'ranch', walls: '#e2cfa8', roof: '#75594c', door: '#2f7f86', trees: 'oak', siding: 'brick' },
  { style: 'farmhouse', walls: '#f4f0e6', roof: '#4a5868', door: '#c5533c', trees: 'oak' },
  { style: 'bungalow', walls: '#9fba9a', roof: '#5f4c46', door: '#e0a63a', trees: 'oak' },
  { style: 'modern', walls: '#ece4d6', roof: '#4b423d', door: '#28333f', trees: 'oak' },
  { style: 'cottage', walls: '#d98d78', roof: '#4f4a55', door: '#3f6f5f', trees: 'cypress', siding: 'stone' },
  { style: 'two_story', walls: '#b5654a', roof: '#4b423d', door: '#28333f', trees: 'oak', siding: 'brick' },
];

const WAITING_UP = 'cottage';

/** The street someone sees before they have one of their own. */
export function Neighbors({ isAsleep = false }: { isAsleep?: boolean }) {
  const { season } = useSky();
  const isOff = ({ style }: House) => isAsleep || style !== WAITING_UP;
  return (
    <div className="street" aria-hidden="true">
      {NEIGHBORS.map((house) => (
        <div className={`lot ${isOff(house) ? 'off' : ''}`} key={house.style}>
          <HouseOnLot house={house} season={season} />
          <div className="info" />
        </div>
      ))}
    </div>
  );
}
