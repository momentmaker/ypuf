import { MS_PER_HOUR } from '../../src/shared/dates.ts';

const NOON = Date.parse('2026-12-24T12:00:00Z');

/** Written the way the service does, from noon in Austin on December 24. */
export function hourly(
  temperatures: number[],
  { words = 'Clear', chance = 0 }: { words?: string; chance?: number } = {},
) {
  const at = (hour: number) => `${new Date(NOON + hour * MS_PER_HOUR).toISOString().slice(0, 19)}-06:00`;
  return {
    properties: {
      periods: temperatures.map((temperature, i) => ({
        startTime: at(i),
        endTime: at(i + 1),
        temperature,
        temperatureUnit: 'F',
        probabilityOfPrecipitation: { value: chance },
        shortForecast: words,
      })),
    },
  };
}
