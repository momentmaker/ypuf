import { describe, expect, it } from 'vitest';
import { readForecast } from '../../src/server/weather/forecast.ts';
import { hourly } from './hours.ts';

describe('the sky in a forecast', () => {
  it.each([
    ['Sunny', 0, 'clear'],
    ['Partly Cloudy', 0, 'clear'],
    ['Mostly Cloudy', 10, 'clouds'],
    ['Rain Showers', 90, 'rain'],
    ['Slight Chance Rain Showers', 20, 'clouds'],
    ['Showers And Thunderstorms', 80, 'storm'],
    ['Light Snow', 70, 'snow'],
    ['Freezing Rain', 80, 'snow'],
    ['Patchy Fog', 0, 'fog'],
  ])('is “%s” at %i%% drawn as %s', (words, chance, sky) => {
    expect(readForecast(hourly([50], { words, chance })).sky).toBe(sky);
  });
});

describe('a hard freeze in a forecast', () => {
  it('is four hours at 28 degrees or less', () => {
    const hours = hourly([40, 34, 28, 26, 22, 27, 33, 45]);
    expect(readForecast(hours).freeze).toEqual({
      from: '2026-12-24T14:00:00-06:00',
      until: '2026-12-24T18:00:00-06:00',
      low: 22,
    });
  });

  it('is nothing when it only dips for an hour or two', () => {
    expect(readForecast(hourly([40, 28, 27, 33, 40])).freeze).toBeNull();
  });

  it('is one long one when a second night follows', () => {
    const night = [30, 28, 25, 24, 27, 30];
    const day = Array.from({ length: 10 }, () => 36);
    const { freeze } = readForecast(hourly([...night, ...day, ...night, 40]));
    expect(freeze).toEqual({
      from: '2026-12-24T13:00:00-06:00',
      until: '2026-12-25T09:00:00-06:00',
      low: 24,
    });
  });

  it('is left out when it’s more than three days away', () => {
    const warm = Array.from({ length: 73 }, () => 45);
    expect(readForecast(hourly([...warm, 20, 20, 20, 20, 20])).freeze).toBeNull();
  });
});

describe('an answer that isn’t a forecast', () => {
  it.each([null, {}, { properties: {} }, { properties: { periods: [] } }])('is refused: %o', (answer) => {
    expect(() => readForecast(answer)).toThrow();
  });
});
