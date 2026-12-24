import type { RefObject } from 'react';
import type { House } from '../../shared/house.ts';
import { HouseDrawing, MailboxAsleep, Paints } from '../street/Lot.tsx';
import { scatter } from '../street/scatter.ts';
import { lightAt, naturalSky } from '../street/sky.ts';
import { HEIGHT, placeHouses, WIDTH } from './picture-layout.ts';

const MIDNIGHT = lightAt(-30);
const HORIZON = 1130;
const MOON = { x: 912, y: 178, radius: 90 };
/** The words go here, so no star does. */
const WORDS = { right: 720, bottom: 920 };
const STARS = Array.from({ length: 110 }, (_, i) => ({
  x: scatter(i * 2) * WIDTH,
  y: scatter(i * 2 + 1) * (HORIZON - 130),
  size: 1.6 + (i % 3) * 0.7,
})).filter(
  ({ x, y }) => (x > WORDS.right || y > WORDS.bottom) && Math.hypot(x - MOON.x, y - MOON.y) > MOON.radius,
);

interface YearSceneProps {
  houses: House[];
  ref: RefObject<SVGSVGElement | null>;
}

/** The street at midnight with every light out. It brings its own paint, because it's saved as a picture. */
export function YearScene({ houses, ref }: YearSceneProps) {
  const { scale, houses: spots, mailbox } = placeHouses(houses.length);
  const [grass = MIDNIGHT.near, soil = MIDNIGHT.near] = MIDNIGHT.ground;
  return (
    <svg ref={ref} width={WIDTH} height={HEIGHT} viewBox={`0 0 ${WIDTH} ${HEIGHT}`} aria-hidden="true">
      <Paints ambient={MIDNIGHT.ambient} />
      <defs>
        <linearGradient id="year-sky" x2="0" y2="1">
          {naturalSky(MIDNIGHT).map(({ at, color }) => (
            <stop key={at} offset={at} stopColor={color} />
          ))}
        </linearGradient>
        <linearGradient id="year-ground" x2="0" y2="1">
          <stop stopColor={grass} />
          <stop offset="1" stopColor={soil} />
        </linearGradient>
      </defs>
      <rect width={WIDTH} height={HORIZON + 60} fill="url(#year-sky)" />
      {STARS.map(({ x, y, size }) => (
        <circle key={`${x},${y}`} cx={x} cy={y} r={size} fill="#fff" opacity={0.75} />
      ))}
      <path d="M914 116a62 62 0 1 0 50 98 50 50 0 1 1-50-98z" fill="#fdf3dc" />
      <path d={`M0 ${HORIZON - 70}c170-52 300-58 470-22s330 52 610-30V${HEIGHT}H0z`} fill={MIDNIGHT.far} />
      <path d={`M0 ${HORIZON - 6}c220-60 380-26 560-34s300-56 520-22V${HEIGHT}H0z`} fill={MIDNIGHT.near} />
      <rect y={HORIZON + 58} width={WIDTH} height={HEIGHT - HORIZON - 58} fill="url(#year-ground)" />
      {spots.map((spot, i) => {
        const house = houses[i];
        if (!house) return null;
        return (
          <g key={`${spot.x},${spot.y}`} transform={`translate(${spot.x} ${spot.y}) scale(${scale})`}>
            <HouseDrawing house={house} season="lights" />
          </g>
        );
      })}
      <g transform={`translate(${mailbox.x} ${mailbox.y}) scale(${scale})`}>
        <MailboxAsleep />
      </g>
    </svg>
  );
}
