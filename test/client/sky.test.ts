import { describe, expect, it } from 'vitest';
import {
  AUSTIN,
  contrast,
  inkOn,
  isDaylight,
  lightAt,
  moonAt,
  naturalSky,
  placeOf,
  readableSky,
  seasonAt,
  skyColorAt,
  sunAt,
  underWeather,
} from '../../src/client/street/sky.ts';
import { SKIES } from '../../src/shared/weather.ts';

const ATLANTA = placeOf('GA', '30303');

describe('where the sun is', () => {
  it.each([
    ['sunrise in December', '2026-12-21T13:23:00Z', -0.8],
    ['sunset in December', '2026-12-21T23:36:00Z', -0.8],
    ['noon in June', '2026-06-21T18:33:00Z', 83.2],
    ['noon in December', '2026-12-21T18:29:00Z', 36.3],
  ])('is right for %s in Austin', (_, time, height) => {
    expect(Math.abs(sunAt(new Date(time), AUSTIN).height - height)).toBeLessThan(1);
  });

  it('sets earlier farther east', () => {
    const evening = new Date('2026-12-21T23:00:00Z');
    expect(sunAt(evening, ATLANTA).height).toBeLessThan(sunAt(evening, AUSTIN).height);
  });

  it('moves from east to west', () => {
    expect(sunAt(new Date('2026-12-21T14:00:00Z'), AUSTIN).hourAngle).toBeLessThan(0);
    expect(sunAt(new Date('2026-12-21T22:00:00Z'), AUSTIN).hourAngle).toBeGreaterThan(0);
  });
});

describe('the moon', () => {
  it.each([
    ['full', '2026-12-24T01:28:00Z', 0.5],
    ['new', '2027-01-07T20:24:00Z', 0],
    ['full', '2027-06-19T00:44:00Z', 0.5],
  ])('is %s on %s', (_, time, phase) => {
    const off = Math.abs(moonAt(new Date(time), AUSTIN).phase - phase);
    expect(Math.min(off, 1 - off)).toBeLessThan(0.03);
  });

  it('is up in the evening when it is full', () => {
    expect(moonAt(new Date('2026-12-24T03:00:00Z'), AUSTIN).height).toBeGreaterThan(20);
  });
});

describe('text on the sky', () => {
  const heights = Array.from({ length: 240 }, (_, i) => i / 2 - 30);

  it.each([0.42, 0.62, 0.8])('can be read down to %f of the sky at every height of the sun', (reach) => {
    const worst = heights.map((height) => {
      const light = lightAt(height);
      const sky = readableSky(light, reach);
      return Math.min(
        ...[0, 0.1, 0.25, 0.4, 0.5, 0.6, 0.7, 0.8]
          .filter((fraction) => fraction <= reach)
          .map((fraction) => contrast(inkOn(light), skyColorAt(sky, fraction))),
      );
    });
    expect(Math.min(...worst)).toBeGreaterThanOrEqual(4.5);
  });

  it.each([35, -20])('does not change the sky with the sun at %i', (height) => {
    const light = lightAt(height);
    const sky = readableSky(light, 0.8);
    expect(sky.map(({ color }) => color)).toEqual(sky.map(({ at }) => skyColorAt(naturalSky(light), at)));
  });

  it('keeps the sunset on the horizon', () => {
    const light = lightAt(-1);
    expect(skyColorAt(readableSky(light, 0.62), 1)).toBe(light.sky.at(-1));
  });

  it('is dark by day and white at night', () => {
    expect([inkOn(lightAt(35)), inkOn(lightAt(-20))]).toEqual(['#02060f', '#ffffff']);
  });
});

describe('light for working', () => {
  it('is day until about sunset and night after', () => {
    expect(isDaylight(sunAt(new Date('2026-12-21T22:00:00Z'), AUSTIN).height)).toBe(true);
    expect(isDaylight(sunAt(new Date('2026-12-22T00:30:00Z'), AUSTIN).height)).toBe(false);
  });
});

describe('the place', () => {
  it('has the Austin skyline only around Austin', () => {
    expect(placeOf('TX', '78664').skyline).toBe('austin');
    expect(placeOf('TX', '78701').skyline).toBe('austin');
    expect(placeOf('TX', '77002').skyline).toBeNull();
    expect(placeOf('GA', '78664').skyline).toBeNull();
  });

  it('falls back to Austin when the state is unknown', () => {
    expect(placeOf('ZZ', '00000')).toMatchObject({ latitude: AUSTIN.latitude, skyline: null });
  });
});

describe('the season', () => {
  it.each([
    [11, 'lights'],
    [3, 'bluebonnets'],
    [6, 'fireflies'],
    [9, 'pumpkins'],
    [0, null],
  ])('in month index %i in Texas is %s', (month, season) => {
    expect(seasonAt(new Date(2026, month, 15), 'TX')).toBe(season);
  });

  it('keeps bluebonnets in Texas', () => {
    expect(seasonAt(new Date(2026, 3, 15), 'GA')).toBeNull();
  });
});

describe('a sky with weather in it', () => {
  it('stays as it is when it’s clear', () => {
    expect(underWeather(lightAt(30), 'clear')).toEqual(lightAt(30));
  });

  it.each(SKIES)('leaves words readable at any hour with %s', (kind) => {
    const worst = Array.from({ length: 61 }, (_, i) => {
      const light = underWeather(lightAt(i - 20), kind);
      const sky = readableSky(light, 0.6);
      return Math.min(...[0, 0.2, 0.4, 0.6].map((at) => contrast(inkOn(light), skyColorAt(sky, at))));
    });
    expect(Math.min(...worst)).toBeGreaterThanOrEqual(4.5);
  });
});
