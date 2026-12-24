import { type CSSProperties, type RefObject, useLayoutEffect, useState } from 'react';
import { type Size, useSize } from '../ui/useSize.ts';
import { useSky } from './SkyProvider.tsx';
import { scatter } from './scatter.ts';
import { inkOn, type Light, mix, readableSky, skyGradient } from './sky.ts';
import { Weather } from './Weather.tsx';

const PHONE_WIDTH = 760;
const HIGHEST_SUN = 0.87;
/** Two pale discs beside each other look like a mistake, so the moon waits for the sun to leave. */
const SUN_IS_GONE = -4;

interface SkyProps {
  /** A strip across the top of a page, not the whole home screen. */
  isStrip?: boolean;
}

/** Fills its parent, from the top down to the horizon. */
export function Sky({ isStrip = false }: SkyProps) {
  const { light, sun, moon, place, weather } = useSky();
  const [ref, size] = useSize<HTMLDivElement>();
  const reach = useWordsReach(ref);
  const sunSpot = spotFor(sun, size, isStrip);
  const moonSpot = spotFor(moon, size, isStrip);
  const shine = { clear: 1, clouds: 0.75, fog: 0.4, snow: 0, rain: 0, storm: 0 }[weather];
  const moonlight = Math.min(1, (SUN_IS_GONE - sun.height) / 4) * shine;
  return (
    <div className="sky" ref={ref} style={{ background: skyGradient(readableSky(light, reach)) }}>
      <svg className="heaven" aria-hidden="true">
        {light.stars > 0 && <Stars size={size} strength={light.stars} moon={moonSpot} />}
        {sunSpot && shine > 0 && (
          <g className="orb" opacity={shine}>
            <circle cx={sunSpot.x} cy={sunSpot.y} r={sunSpot.radius * 5} fill="url(#sun-glow)" />
            <circle cx={sunSpot.x} cy={sunSpot.y} r={sunSpot.radius} fill="#fff3cf" />
          </g>
        )}
        {moonSpot && moonlight > 0 && (
          <g className="orb">
            <Moon spot={moonSpot} phase={moon.phase} opacity={moonlight} />
          </g>
        )}
      </svg>
      <Weather kind={weather} light={light} isStrip={isStrip} />
      <svg className="hills" aria-hidden="true" viewBox="0 0 1440 230" preserveAspectRatio="none">
        <path
          d="M0 230V120c110-26 220-46 330-30s190 40 320 16 240-52 380-24 280 30 410 6v142z"
          fill={hazy(light)}
        />
      </svg>
      {place.skyline === 'austin' && <AustinSkyline light={light} />}
      <svg className="hills" aria-hidden="true" viewBox="0 0 1440 230" preserveAspectRatio="none">
        <path d="M0 230V172c150-30 260 8 420-6s240-34 400-8 330 10 620-14v86z" fill={light.near} />
      </svg>
    </div>
  );
}

/** Far hills take on the sky behind them. They stay solid, so the moon can set. */
const hazy = ({ sky, far }: Light): string => mix(sky.at(-1) ?? far, far, 0.62);

interface Spot {
  x: number;
  y: number;
  radius: number;
}

function spotFor(
  { height, hourAngle }: { height: number; hourAngle: number },
  { width, height: skyHeight }: Size,
  isStrip: boolean,
): Spot | null {
  const isBelowHorizon = height < -6;
  if (isBelowHorizon || width === 0) return null;
  const isPhone = width <= PHONE_WIDTH;
  const across = Math.min(1, Math.max(0, (hourAngle + 105) / 210));
  const up = Math.min(1, Math.sin((height * Math.PI) / 180) / HIGHEST_SUN);
  const climb = isStrip ? 0.36 : isPhone ? 0.5 : 0.63;
  return {
    x: width * (0.6 + (isPhone ? 0.3 : 0.35) * across),
    y: skyHeight * (0.93 - climb * up),
    radius: isStrip || isPhone ? 20 : 34,
  };
}

function Moon({ spot, phase, opacity }: { spot: Spot; phase: number; opacity: number }) {
  const { x, y, radius } = spot;
  const bulge = Math.cos(phase * 2 * Math.PI);
  const isWaxing = phase < 0.5;
  const isCrescent = isWaxing ? bulge > 0 : bulge < 0;
  return (
    <path
      transform={`translate(${x} ${y})`}
      d={`M0 ${-radius}A${radius} ${radius} 0 0 ${isWaxing ? 1 : 0} 0 ${radius}A${Math.abs(bulge) * radius} ${radius} 0 0 ${isCrescent ? 0 : 1} 0 ${-radius}z`}
      fill="#fdf3dc"
      opacity={opacity}
    />
  );
}

const STAR_COUNT = 90;

function Stars({ size, strength, moon }: { size: Size; strength: number; moon: Spot | null }) {
  const isPhone = size.width <= PHONE_WIDTH;
  const words = isPhone ? { width: size.width, height: 270 } : { width: size.width * 0.62, height: 360 };
  const menuHeight = isPhone ? 64 : 92;
  const stars = Array.from({ length: STAR_COUNT }, (_, i) => ({
    id: i,
    x: scatter(i * 2) * size.width,
    y: scatter(i * 2 + 1) * size.height * 0.62,
  })).filter(({ x, y }) => {
    const isBehindWords = y < menuHeight || (x < words.width && y < words.height);
    const isBehindMoon = moon !== null && Math.hypot(x - moon.x, y - moon.y) < moon.radius + 16;
    return !isBehindWords && !isBehindMoon;
  });
  return stars.map(({ id, x, y }) => (
    <circle
      key={id}
      className="star"
      style={{ animationDelay: `${-id * 0.7}s` }}
      cx={x}
      cy={y}
      r={1 + (id % 3) * 0.4}
      fill="#fff"
      opacity={0.8 * strength}
    />
  ));
}

const BLOCKS: [x: number, height: number, width: number][] = [
  [742, 58, 15],
  [759, 84, 12],
  [773, 70, 17],
  [826, 104, 14],
  [842, 78, 18],
  [888, 92, 13],
  [903, 66, 19],
  [924, 80, 11],
  [937, 54, 20],
];

function AustinSkyline({ light }: { light: Light }) {
  return (
    <svg className="skyline" aria-hidden="true" viewBox="684 78 280 112">
      <g fill={mix(light.far, light.near, 0.3)}>
        {BLOCKS.map(([x, height, width]) => (
          <rect key={x} x={x} y={190 - height} width={width} height={height} />
        ))}
        <path d="M793 190V96h3v-9h3v-9l7-13 7 13v9h3v9h3v94z" />
        <path d="M862 190v-62h4v-25h-3V79h5V58h13v21h4v24h-3v25h3v62z" />
        <path d="M690 190v-18h16v-9h4c0-13 5-19 11-21v-8h2v8c6 2 11 8 11 21h4v9h16v18z" />
      </g>
      <g fill="#ffdf9a" opacity={0.75 * light.night}>
        {BLOCKS.flatMap(([x, height, width], i) =>
          [0, 1, 2, 3].map((floor) => (
            <rect
              key={`${x}-${floor}`}
              x={x + 3 + ((i * 5 + floor * 7) % (width - 5))}
              y={198 - height + floor * 13}
              width={1.6}
              height={2.2}
            />
          )),
        )}
      </g>
    </svg>
  );
}

/** How far down the sky the words in front of it go. */
function useWordsReach(sky: RefObject<HTMLElement | null>): number {
  const [reach, setReach] = useState(1);
  useLayoutEffect(() => {
    const behind = sky.current;
    const words = [...(behind?.closest('[data-sky]')?.querySelectorAll('.on-sky') ?? [])];
    if (!behind || words.length === 0) return;
    const measure = () => {
      const { top, height } = behind.getBoundingClientRect();
      const lowest = Math.max(...words.map((block) => block.getBoundingClientRect().bottom));
      if (height > 0) setReach((lowest - top) / height);
    };
    measure();
    const observer = new ResizeObserver(measure);
    for (const element of [behind, ...words]) observer.observe(element);
    return () => observer.disconnect();
  }, [sky]);
  return reach;
}

/** Goes around a sky and the words on it. */
export function useSkyInk(): CSSProperties {
  const { light } = useSky();
  return { '--sky-ink': inkOn(light) } as CSSProperties;
}
