import { Link } from 'react-router';
import type { HomeProperty } from '../../shared/home.ts';
import { houseOf, nameOf } from '../properties.ts';
import { HouseDrawing } from './Lot.tsx';
import { hillSpots } from './layout.ts';
import { useSky } from './SkyProvider.tsx';
import { mix } from './sky.ts';

const WIDTH = 430;
const MOST_DRAWN = 24;

/** Rises from the street on one side, and comes back down to it on the other. */
const slope = (y: number) =>
  `M-90 1C-40 1-34 ${y + 12} 24 ${y + 9}C140 ${y - 3} 290 ${y + 2} ${WIDTH - 24} ${y + 11}C${WIDTH + 40} ${y + 16} ${WIDTH + 50} 1 ${WIDTH + 110} 1z`;

/** The rest of a long street, asleep on the hill. Every house still opens its own page. */
export function Hillside({ homes }: { homes: HomeProperty[] }) {
  const { light, season } = useSky();
  const { rows, scale } = hillSpots(Math.min(homes.length, MOST_DRAWN), WIDTH);
  let next = 0;
  return (
    <svg className="hillside" viewBox={`0 -230 ${WIDTH} 264`} aria-hidden="true">
      {rows.map(({ y, spots }, i) => (
        <g key={y}>
          {y < 0 && <path d={slope(y)} fill={mix(light.far, light.near, (i + 1) / rows.length)} />}
          {spots.map((x) => {
            const home = homes[next++];
            if (!home) return null;
            return (
              <Link key={home.id} to={`/properties/${home.id}`} tabIndex={-1}>
                <title>{nameOf(home)}</title>
                <g transform={`translate(${x} ${y}) scale(${scale})`}>
                  <HouseDrawing house={houseOf(home)} season={season} />
                </g>
              </Link>
            );
          })}
        </g>
      ))}
    </svg>
  );
}
