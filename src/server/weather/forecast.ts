import { z } from 'zod';
import { MS_PER_HOUR } from '../../shared/dates.ts';
import type { Freeze, SkyKind } from '../../shared/weather.ts';

const Forecast = z.object({
  properties: z.object({
    periods: z
      .array(
        z.object({
          startTime: z.string(),
          endTime: z.string(),
          temperature: z.number(),
          probabilityOfPrecipitation: z.object({ value: z.number().nullable() }),
          shortForecast: z.string(),
        }),
      )
      .min(1),
  }),
});

type Hour = z.infer<typeof Forecast>['properties']['periods'][number];

export interface Outlook {
  sky: SkyKind;
  temperature: number;
  freeze: Freeze | null;
}

/** Below this, it probably stays dry. */
const LIKELY = 55;

const WORDS: [RegExp, SkyKind][] = [
  [/thunder/i, 'storm'],
  [/snow|sleet|ice|freezing|wintry|flurries/i, 'snow'],
  [/rain|shower|drizzle/i, 'rain'],
];

function skyIn({ shortForecast, probabilityOfPrecipitation }: Hour): SkyKind {
  const falling = WORDS.find(([words]) => words.test(shortForecast));
  if (falling) return (probabilityOfPrecipitation.value ?? 0) >= LIKELY ? falling[1] : 'clouds';
  if (/fog/i.test(shortForecast)) return 'fog';
  return /mostly cloudy|^cloudy|overcast/i.test(shortForecast) ? 'clouds' : 'clear';
}

/** Austin's water utility started its freeze advice at four hours of 28 degrees or less. */
const HARD_FREEZE = 28;
const HOURS_OF_FREEZE = 4;
const HOURS_AHEAD = 72;
/** Two cold nights in a row are one freeze to get ready for. */
const HOURS_BETWEEN = 18;

/** Runs of cold hours, as the first and last of each. */
function coldRuns(hours: Hour[]): Hour[][] {
  return hours.reduce<Hour[][]>((runs, hour, i) => {
    if (hour.temperature > HARD_FREEZE) return runs;
    const before = hours[i - 1];
    const isMore = before !== undefined && before.temperature <= HARD_FREEZE;
    if (isMore) runs.at(-1)?.push(hour);
    else runs.push([hour]);
    return runs;
  }, []);
}

function freezeIn(hours: Hour[]): Freeze | null {
  const [first, ...later] = coldRuns(hours.slice(0, HOURS_AHEAD)).filter(
    (run) => run.length >= HOURS_OF_FREEZE,
  );
  if (!first) return null;
  const cold = [...first];
  for (const run of later) {
    const gap = Date.parse(run[0]?.startTime ?? '') - Date.parse(cold.at(-1)?.endTime ?? '');
    if (gap > HOURS_BETWEEN * MS_PER_HOUR) break;
    cold.push(...run);
  }
  return {
    from: cold[0]?.startTime ?? '',
    until: cold.at(-1)?.endTime ?? '',
    low: Math.min(...cold.map(({ temperature }) => temperature)),
  };
}

/** Reads what the National Weather Service expects for each hour. Throws when it's something else. */
export function readForecast(answer: unknown): Outlook {
  const { periods } = Forecast.parse(answer).properties;
  const [now] = periods;
  if (!now) throw new Error('A forecast without hours');
  return { sky: skyIn(now), temperature: now.temperature, freeze: freezeIn(periods) };
}
