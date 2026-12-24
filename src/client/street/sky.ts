import type { SkyKind } from '../../shared/weather.ts';

export interface Place {
  latitude: number;
  longitude: number;
  state: string;
  skyline: 'austin' | null;
}

export type Season = 'lights' | 'bluebonnets' | 'fireflies' | 'pumpkins' | null;

export interface Light {
  /** Five colors from the top of the sky to the horizon. */
  sky: string[];
  far: string;
  near: string;
  ground: string[];
  /** What the daylight colors of a house are multiplied by. */
  ambient: number[];
  /** 0 by day, 1 once lamps are the brightest thing around. */
  night: number;
  stars: number;
}

const RADIANS = Math.PI / 180;
const MS_PER_DAY = 24 * 60 * 60 * 1000;
const EARTH_TILT = 23.44;
const LUNAR_MONTH_DAYS = 29.530588;
const KNOWN_NEW_MOON = Date.UTC(2000, 0, 6, 18, 14);

/** The largest city of each state, near enough to know when it gets dark there. */
const STATE_PLACES: Record<string, [latitude: number, longitude: number]> = {
  AL: [34.7, -86.6],
  AK: [61.2, -149.9],
  AZ: [33.4, -112.1],
  AR: [34.7, -92.3],
  CA: [34.1, -118.2],
  CO: [39.7, -105],
  CT: [41.2, -73.2],
  DE: [39.7, -75.5],
  DC: [38.9, -77],
  FL: [30.3, -81.7],
  GA: [33.7, -84.4],
  HI: [21.3, -157.9],
  ID: [43.6, -116.2],
  IL: [41.9, -87.6],
  IN: [39.8, -86.2],
  IA: [41.6, -93.6],
  KS: [37.7, -97.3],
  KY: [38.3, -85.8],
  LA: [30, -90.1],
  ME: [43.7, -70.3],
  MD: [39.3, -76.6],
  MA: [42.4, -71.1],
  MI: [42.3, -83],
  MN: [45, -93.3],
  MS: [32.3, -90.2],
  MO: [39.1, -94.6],
  MT: [45.8, -108.5],
  NE: [41.3, -95.9],
  NV: [36.2, -115.1],
  NH: [43, -71.5],
  NJ: [40.7, -74.2],
  NM: [35.1, -106.6],
  NY: [40.7, -74],
  NC: [35.2, -80.8],
  ND: [46.9, -96.8],
  OH: [40, -83],
  OK: [35.5, -97.5],
  OR: [45.5, -122.7],
  PA: [40, -75.2],
  RI: [41.8, -71.4],
  SC: [32.8, -79.9],
  SD: [43.5, -96.7],
  TN: [36.2, -86.8],
  TX: [30.27, -97.74],
  UT: [40.8, -111.9],
  VT: [44.5, -73.2],
  VA: [36.9, -76],
  WA: [47.6, -122.3],
  WV: [38.4, -81.6],
  WI: [43, -87.9],
  WY: [41.1, -104.8],
};

export const STATES = Object.keys(STATE_PLACES);

export const AUSTIN: Place = { latitude: 30.27, longitude: -97.74, state: 'TX', skyline: 'austin' };

export function placeOf(state: string, zip: string): Place {
  const [latitude, longitude] = STATE_PLACES[state] ?? [AUSTIN.latitude, AUSTIN.longitude];
  const isNearAustin = state === 'TX' && /^78[67]/.test(zip);
  return { latitude, longitude, state, skyline: isNearAustin ? 'austin' : null };
}

function dayOfYear(at: Date): number {
  return (at.getTime() - Date.UTC(at.getUTCFullYear(), 0, 0)) / MS_PER_DAY;
}

function heightAbove(latitude: number, declination: number, hourAngle: number): number {
  const sine =
    Math.sin(latitude * RADIANS) * Math.sin(declination * RADIANS) +
    Math.cos(latitude * RADIANS) * Math.cos(declination * RADIANS) * Math.cos(hourAngle * RADIANS);
  return Math.asin(sine) / RADIANS;
}

/** Degrees from -180 to 180. Negative is east of south, before the highest point. */
function normalizeAngle(degrees: number): number {
  return ((((degrees + 180) % 360) + 360) % 360) - 180;
}

export function sunAt(at: Date, place: Place): { height: number; hourAngle: number } {
  const day = dayOfYear(at);
  const season = ((2 * Math.PI) / 364) * (day - 81);
  const clockCorrection = 9.87 * Math.sin(2 * season) - 7.53 * Math.cos(season) - 1.5 * Math.sin(season);
  const solarHours = at.getUTCHours() + at.getUTCMinutes() / 60 + clockCorrection / 60 + place.longitude / 15;
  const hourAngle = normalizeAngle((solarHours - 12) * 15);
  const declination = -EARTH_TILT * Math.cos(((2 * Math.PI) / 365.24) * (day + 10));
  return { height: heightAbove(place.latitude, declination, hourAngle), hourAngle };
}

/** Phase goes from 0 (new) through 0.5 (full) back to 1. */
export function moonAt(at: Date, place: Place): { height: number; hourAngle: number; phase: number } {
  const months = (at.getTime() - KNOWN_NEW_MOON) / MS_PER_DAY / LUNAR_MONTH_DAYS;
  const phase = ((months % 1) + 1) % 1;
  const hourAngle = normalizeAngle(sunAt(at, place).hourAngle - phase * 360);
  const alongItsPath = 2 * Math.PI * ((dayOfYear(at) - 80) / 365.24 + phase);
  const declination = Math.asin(Math.sin(EARTH_TILT * RADIANS) * Math.sin(alongItsPath)) / RADIANS;
  return { height: heightAbove(place.latitude, declination, hourAngle), hourAngle, phase };
}

type ColorKey = Pick<Light, 'sky' | 'far' | 'near' | 'ground' | 'ambient'>;

/** Colors by the height of the sun in degrees. */
const COLOR_KEYS: [height: number, colors: ColorKey][] = [
  [
    -16,
    {
      sky: ['#070e26', '#0f1c44', '#1c2f60', '#2c4274', '#3a5080'],
      far: '#1f3058',
      near: '#17254a',
      ground: ['#152243', '#0a1228'],
      ambient: [0.37, 0.43, 0.62],
    },
  ],
  [
    -6,
    {
      sky: ['#13224a', '#2d487f', '#777bab', '#dd9f9a', '#f8cf9f'],
      far: '#7277a3',
      near: '#435384',
      ground: ['#1c2c50', '#0f1a35'],
      ambient: [0.52, 0.55, 0.76],
    },
  ],
  [
    -1,
    {
      sky: ['#2b4984', '#566a9f', '#b58ba8', '#f0a78a', '#ffd59a'],
      far: '#a98aa5',
      near: '#66668f',
      ground: ['#2a3456', '#161f3a'],
      ambient: [0.78, 0.68, 0.76],
    },
  ],
  [
    8,
    {
      sky: ['#5b93c9', '#8bb6da', '#cdd8df', '#f4dbb9', '#fbe6c4'],
      far: '#a3b7ad',
      near: '#6f8f7c',
      ground: ['#33544a', '#1d382f'],
      ambient: [1, 0.93, 0.84],
    },
  ],
  [
    30,
    {
      sky: ['#4b90cd', '#79b2df', '#a6cee9', '#cde3ee', '#e6eff0'],
      far: '#8fb3a6',
      near: '#5f8f74',
      ground: ['#2f5f4a', '#1b3f32'],
      ambient: [1, 1, 1],
    },
  ],
];

const SKY_STOPS = [0, 0.38, 0.66, 0.86, 1];

const limit = (value: number) => Math.min(1, Math.max(0, value));

const mixNumber = (from: number, to: number, share: number) => from + (to - from) * share;

function channels(color: string): number[] {
  return [1, 3, 5].map((start) => Number.parseInt(color.slice(start, start + 2), 16));
}

export function mix(from: string, to: string, share: number): string {
  const target = channels(to);
  const mixed = channels(from).map((value, i) => Math.round(mixNumber(value, target[i] ?? 0, share)));
  return `#${mixed.map((value) => value.toString(16).padStart(2, '0')).join('')}`;
}

const mixAll = (from: string[], to: string[], share: number) =>
  from.map((color, i) => mix(color, to[i] ?? color, share));

export function lightAt(sunHeight: number): Light {
  const next = COLOR_KEYS.findIndex(([height]) => height > sunHeight);
  const upper = COLOR_KEYS[next === -1 ? COLOR_KEYS.length - 1 : next];
  const lower = next === -1 ? upper : COLOR_KEYS[Math.max(0, next - 1)];
  if (!upper || !lower) throw new Error('There are no sky colors');
  const [lowHeight, low] = lower;
  const [highHeight, high] = upper;
  const share = lowHeight === highHeight ? 0 : limit((sunHeight - lowHeight) / (highHeight - lowHeight));
  return {
    sky: mixAll(low.sky, high.sky, share),
    far: mix(low.far, high.far, share),
    near: mix(low.near, high.near, share),
    ground: mixAll(low.ground, high.ground, share),
    ambient: low.ambient.map((value, i) => mixNumber(value, high.ambient[i] ?? value, share)),
    night: limit((3 - sunHeight) / 7),
    stars: limit((-4 - sunHeight) / 8),
  };
}

const GRAY_DAY = '#b3bcc6';
const GRAY_NIGHT = '#222b40';
/** How much of the sky's own color each kind of weather takes away. */
const GRAYNESS: Record<SkyKind, number> = {
  clear: 0,
  clouds: 0.4,
  fog: 0.55,
  snow: 0.55,
  rain: 0.68,
  storm: 0.8,
};

/** The same hour with weather in it. */
export function underWeather(light: Light, kind: SkyKind): Light {
  const share = GRAYNESS[kind];
  if (share === 0) return light;
  const gray = mix(GRAY_DAY, GRAY_NIGHT, light.night);
  const dull = (color: string, much = share) => mix(color, gray, much);
  return {
    ...light,
    sky: light.sky.map((color) => dull(color)),
    far: dull(light.far, share * 0.6),
    near: dull(light.near, share * 0.4),
    ground: light.ground.map((color) => dull(color, share * 0.18)),
    ambient: light.ambient.map((value) => value * (1 - share * 0.16)),
    stars: light.stars * Math.max(0, 1 - share * 1.8),
  };
}

/** The last glow after sunset still counts as day. */
export function isDaylight(sunHeight: number): boolean {
  return sunHeight > -3;
}

/** One color of a sky, and where it is: 0 is the top and 1 is the horizon. */
interface SkyStop {
  at: number;
  color: string;
}

export function naturalSky({ sky }: Light): SkyStop[] {
  return sky.map((color, i) => ({ at: SKY_STOPS[i] ?? 1, color }));
}

export function skyGradient(sky: SkyStop[]): string {
  return `linear-gradient(${sky.map(({ at, color }) => `${color} ${Math.round(at * 100)}%`).join(', ')})`;
}

export function skyColorAt(sky: SkyStop[], fraction: number): string {
  const next = Math.max(
    1,
    sky.findIndex(({ at }) => at >= limit(fraction)),
  );
  const [above, below] = [sky[next - 1], sky[next]];
  if (!above || !below) throw new Error('A sky needs at least two colors');
  return mix(above.color, below.color, (limit(fraction) - above.at) / (below.at - above.at));
}

const LIGHT_INK = '#ffffff';
const DARK_INK = '#02060f';

function luminance(color: string): number {
  const [red = 0, green = 0, blue = 0] = channels(color).map((value) => {
    const share = value / 255;
    return share <= 0.03928 ? share / 12.92 : ((share + 0.055) / 1.055) ** 2.4;
  });
  return 0.2126 * red + 0.7152 * green + 0.0722 * blue;
}

export function contrast(a: string, b: string): number {
  const [lighter = 0, darker = 0] = [luminance(a), luminance(b)].sort((x, y) => y - x);
  return (lighter + 0.05) / (darker + 0.05);
}

/** Words never reach lower than this. */
const LOWEST_WORDS = 0.8;
const FINE_STOPS = Array.from({ length: 21 }, (_, i) => i / 20);

/** One ink for the whole sky, so words next to each other always match. */
export function inkOn(light: Light): string {
  const natural = naturalSky(light);
  const behind = FINE_STOPS.filter((at) => at <= LOWEST_WORDS).map((at) => skyColorAt(natural, at));
  const worst = (ink: string) => Math.min(...behind.map((color) => contrast(ink, color)));
  return worst(LIGHT_INK) >= worst(DARK_INK) ? LIGHT_INK : DARK_INK;
}

/** A little over the 4.5 that small text needs, because colors between two stops are mixed. */
const READABLE = 4.6;
const DEEP_DUSK = '#0d1738';
const HAZE = '#ffffff';
/** How far below the words the sky takes to get back to its own colors. */
const FADE = 0.2;

function shadeNeeded(color: string, ink: string, shade: string): number {
  let share = 0;
  while (share < 1 && contrast(ink, mix(color, shade, share)) < READABLE) share += 0.02;
  return share;
}

/**
 * Around sunrise and sunset no ink can be read on every color of the sky. Then the sky behind the words
 * is a bit deeper, or hazier, than it really is. The horizon keeps its colors.
 */
export function readableSky(light: Light, wordsReach: number): SkyStop[] {
  const natural = naturalSky(light);
  const ink = inkOn(light);
  const shade = ink === LIGHT_INK ? DEEP_DUSK : HAZE;
  const reach = Math.min(wordsReach, LOWEST_WORDS);
  const atTheEnd = shadeNeeded(skyColorAt(natural, reach), ink, shade);
  return FINE_STOPS.map((at) => {
    const color = skyColorAt(natural, at);
    const isBehindWords = at <= reach;
    const share = isBehindWords ? shadeNeeded(color, ink, shade) : atTheEnd * limit(1 - (at - reach) / FADE);
    return { at, color: mix(color, shade, share) };
  });
}

export function seasonAt(at: Date, state: string): Season {
  const month = at.getMonth() + 1;
  if (month === 12) return 'lights';
  if (month >= 3 && month <= 5) return state === 'TX' ? 'bluebonnets' : null;
  if (month >= 6 && month <= 9) return 'fireflies';
  if (month === 10 || month === 11) return 'pumpkins';
  return null;
}
