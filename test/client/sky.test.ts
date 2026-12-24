import { describe, expect, it } from 'vitest';
import {
  AUSTIN,
  contrast,
  inkOn,
  isDaylight,
  lightAt,
  moonAt,
  placeOf,
  seasonAt,
  skyColorAt,
  sunAt,
} from '../../src/client/street/sky.ts';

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
  it('can be read at every height of the sun and everywhere on the sky', () => {
    let worst = 21;
    for (let height = -30; height <= 90; height += 0.5) {
      for (let fraction = 0; fraction <= 1; fraction += 0.05) {
        const color = skyColorAt(lightAt(height), fraction);
        worst = Math.min(worst, contrast(inkOn(color), color));
      }
    }
    expect(worst).toBeGreaterThanOrEqual(4.5);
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

describe('ink that works across a whole line', () => {
  it('picks the color that reads best where it reads worst', () => {
    expect(inkOn('#101a3a', '#1c2f60')).toBe('#ffffff');
    expect(inkOn('#bfe0f5', '#4a90d0')).toBe('#02060f');
    expect(inkOn('#4a90d0', '#101a3a')).toBe('#ffffff');
  });
});
