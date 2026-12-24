import { MS_PER_HOUR } from '../../shared/dates.ts';
import type { AccountContext } from '../context.ts';
import { placeOfArea } from './areas.ts';
import { type Outlook, readForecast } from './forecast.ts';

type Base = Pick<AccountContext, 'db' | 'now' | 'askWeather'>;

const SERVICE = 'https://api.weather.gov';
/** They write a new forecast about once an hour. */
const FRESH_FOR_MS = 1.5 * MS_PER_HOUR;
/** An older one is worse than none. */
const GOOD_FOR_MS = 12 * MS_PER_HOUR;
/** Each area takes one or two requests, and nobody waits for more than this many. */
const MOST_AT_ONCE = 4;
const MOST_IN_AN_HOUR = 20;

interface WeatherRow extends Omit<Outlook, 'freeze'> {
  area: string;
  forecastPath: string;
  freezeFrom: string | null;
  freezeUntil: string | null;
  freezeLow: number | null;
  checkedAt: string;
}

export interface AreaWeather extends Outlook {
  area: string;
}

const ageOf = ({ checkedAt }: WeatherRow, now: Date) => now.getTime() - Date.parse(checkedAt);

/** Asks the National Weather Service. It gets the middle of an area, and never an address or a name. */
export async function askNationalWeatherService(path: string): Promise<unknown> {
  const response = await fetch(SERVICE + path, {
    headers: { 'User-Agent': 'weather-over-rentals/1.0', Accept: 'application/geo+json' },
    signal: AbortSignal.timeout(6000),
  });
  if (!response.ok) throw new Error(`The weather service answered ${response.status}`);
  return response.json();
}

async function findForecast(base: Base, area: string): Promise<string | null> {
  const place = placeOfArea(area);
  if (!place) return null;
  const answer = (await base.askWeather(`/points/${place}`)) as { properties?: { forecastHourly?: string } };
  const url = answer.properties?.forecastHourly;
  if (!url?.startsWith(`${SERVICE}/gridpoints/`)) throw new Error('The weather service has no forecast here');
  return url.slice(SERVICE.length);
}

async function check(base: Base, area: string, known: WeatherRow | undefined): Promise<void> {
  const path = known?.forecastPath ?? (await findForecast(base, area));
  if (path === null) return;
  const { sky, temperature, freeze } = readForecast(await base.askWeather(path));
  await base.db
    .prepare(
      `INSERT INTO weather (area, forecast_path, sky, temperature, freeze_from, freeze_until, freeze_low, checked_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?)
       ON CONFLICT (area) DO UPDATE SET sky = excluded.sky, temperature = excluded.temperature,
         freeze_from = excluded.freeze_from, freeze_until = excluded.freeze_until,
         freeze_low = excluded.freeze_low, checked_at = excluded.checked_at`,
    )
    .bind(
      area,
      path,
      sky,
      Math.round(temperature),
      freeze?.from ?? null,
      freeze?.until ?? null,
      freeze?.low ?? null,
      base.now.toISOString(),
    )
    .run();
}

async function readRows({ db }: Pick<Base, 'db'>, areas: string[]): Promise<Map<string, WeatherRow>> {
  const { results } = await db
    .prepare(
      `SELECT area, forecast_path AS forecastPath, sky, temperature, freeze_from AS freezeFrom,
              freeze_until AS freezeUntil, freeze_low AS freezeLow, checked_at AS checkedAt
       FROM weather WHERE area IN (SELECT value FROM json_each(?))`,
    )
    .bind(JSON.stringify(areas))
    .all<WeatherRow>();
  return new Map(results.map((row) => [row.area, row]));
}

/** Brings the oldest forecasts up to date. When one can't be, the last one stays. */
async function refresh(base: Base, areas: string[], most: number): Promise<void> {
  const rows = await readRows(base, areas);
  const isOld = (area: string) => {
    const row = rows.get(area);
    return !row || ageOf(row, base.now) > FRESH_FOR_MS;
  };
  const checkedAt = (area: string) => rows.get(area)?.checkedAt ?? '';
  const oldest = areas.filter(isOld).toSorted((a, b) => checkedAt(a).localeCompare(checkedAt(b)));
  const checks = await Promise.allSettled(
    oldest.slice(0, most).map((area) => check(base, area, rows.get(area))),
  );
  for (const one of checks) {
    if (one.status === 'rejected') console.warn('No new forecast', String(one.reason).slice(0, 200));
  }
}

function present(
  { area, sky, temperature, freezeFrom, freezeUntil, freezeLow }: WeatherRow,
  now: Date,
): AreaWeather {
  const isComing = freezeFrom !== null && freezeUntil !== null && Date.parse(freezeUntil) > now.getTime();
  const freeze = isComing ? { from: freezeFrom, until: freezeUntil, low: freezeLow ?? 0 } : null;
  return { area, sky, temperature, freeze };
}

/** What was last heard about these areas. Areas without a recent forecast are left out. */
export async function lastWeather(base: Pick<Base, 'db' | 'now'>, areas: string[]): Promise<AreaWeather[]> {
  const rows = await readRows(base, areas);
  return areas.flatMap((area) => {
    const row = rows.get(area);
    return row && ageOf(row, base.now) <= GOOD_FOR_MS ? [present(row, base.now)] : [];
  });
}

export async function weatherIn(base: Base, areas: string[]): Promise<AreaWeather[]> {
  await refresh(base, areas, MOST_AT_ONCE);
  return lastWeather(base, areas);
}

/** So that a freeze is known before anyone looks. */
export async function checkWeather(base: Base): Promise<void> {
  const { results } = await base.db
    .prepare('SELECT DISTINCT substr(zip, 1, 3) AS area FROM properties')
    .all<{ area: string }>();
  await refresh(
    base,
    results.map(({ area }) => area),
    MOST_IN_AN_HOUR,
  );
}
