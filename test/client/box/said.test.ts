import { describe, expect, it } from 'vitest';
import { amountIn, dayIn, paidWithIn, placesIn, tenantsIn } from '../../../src/client/box/said.ts';

/** A Saturday. */
const TODAY = '2026-12-26';

describe('a day in a few words', () => {
  it.each([
    ['Marcus paid yesterday', '2026-12-25', 'Marcus paid'],
    ['Marcus paid today', '2026-12-26', 'Marcus paid'],
    ['paid on December 3', '2026-12-03', 'paid'],
    ['paid Dec. 3rd', '2026-12-03', 'paid'],
    ['paid on 12/3', '2026-12-03', 'paid'],
    ['paid 11/30/25', '2025-11-30', 'paid'],
    ['paid 2026-11-30', '2026-11-30', 'paid'],
    ['paid December 3, 2025', '2025-12-03', 'paid'],
    ['paid on the 3rd', '2026-12-03', 'paid'],
    ['paid on the 28th', '2026-11-28', 'paid'],
    ['paid Monday', '2026-12-21', 'paid'],
    ['paid last Saturday', '2026-12-19', 'paid'],
    ['Marcus 昨天付了', '2026-12-25', 'Marcus 付了'],
    ['12月3日付了', '2026-12-03', '付了'],
    ['周一付了', '2026-12-21', '付了'],
  ])('reads %s as %s', (words, day, rest) => {
    expect(dayIn(words, TODAY, 'past')).toEqual({ value: day, rest });
  });

  it.each([
    ['leaves January 15', '2027-01-15'],
    ['leaves on the 28th', '2026-12-28'],
    ['leaves on the 3rd', '2027-01-03'],
    ['leaves Monday', '2026-12-28'],
    ['leaves tomorrow', '2026-12-27'],
    ['due 1/5', '2027-01-05'],
  ])('looks ahead when that is what is meant: %s', (words, day) => {
    expect(dayIn(words, TODAY, 'next').value).toBe(day);
  });

  it.each([
    'Marcus paid 1450',
    'paid on February 30',
    'the sun room',
    '2 of 3 keys',
    'a may pole',
    '1/2 inch pipe',
  ])('finds none in %s', (words) => {
    expect(dayIn(words, TODAY, 'past')).toEqual({ value: null, rest: words });
  });
});

describe('an amount in a few words', () => {
  it.each([
    ['Marcus paid 1450', '1450', 'Marcus paid'],
    ['Marcus paid $1,450.50', '1450.50', 'Marcus paid'],
    ['84.12 Home Depot', '84.12', 'Home Depot'],
    ['2 filters 14.50 Lowe’s', '14.50', '2 filters Lowe’s'],
    ['3 keys $12', '12', '3 keys'],
    ['3 keys paid 12', '12', '3 keys paid'],
    ['45 dollars for keys', '45', 'for keys'],
    ['Marcus 付了 1450 元', '1450', 'Marcus 付了'],
    ['It was 84.12.', '84.12', 'It was'],
    ['灯泡 23.5', '23.50', '灯泡'],
    ['7 days, 84 dollars', '84', '7 days'],
  ])('reads %s as %s', (words, amount, rest) => {
    expect(amountIn(words)).toMatchObject({ value: amount, rest });
  });

  it('keeps what stood on each side of it', () => {
    expect(amountIn('amazon 23.10 light bulbs')).toMatchObject({ before: 'amazon', after: 'light bulbs' });
  });

  it.each([
    'A 2x4 board',
    'Marcus paid',
    '1/2 inch pipe',
    '$0',
    'drove 24 miles',
    '2pm',
    'at 2 pm',
    'up 5%',
    '3 months',
  ])('finds none in %s', (words) => {
    expect(amountIn(words).value).toBeNull();
  });
});

describe('how somebody paid', () => {
  it.each([
    ['paid 1450 by Zelle', 'Zelle', 'paid 1450'],
    ['paid 1450 with check 1042', 'check 1042', 'paid 1450'],
    ['paid 1450, check #1042', 'check 1042', 'paid 1450'],
    ['paid 1450 in cash', 'cash', 'paid 1450'],
    ['marcus venmo 1450', 'Venmo', 'marcus 1450'],
    ['paid 1450', null, 'paid 1450'],
    ['check the smoke alarms', null, 'check the smoke alarms'],
  ])('reads %s as %s', (words, note, rest) => {
    expect(paidWithIn(words)).toEqual({ value: note, rest });
  });
});

const unit = (id: string, name: string) => ({ id, name });
const FOURTH = {
  propertyId: 'fourth',
  clusterId: 'c',
  name: 'Fourth Street',
  street: '1204 Fourth Street',
  units: [unit('a', 'A'), unit('b', 'B')],
};
const CEDAR = {
  propertyId: 'cedar',
  clusterId: 'c',
  name: 'Cedar townhouse',
  street: '88 Bend Lane',
  units: [],
};
const OAK = {
  propertyId: 'oak',
  clusterId: 'c',
  name: '410 Oakline Drive',
  street: '410 Oakline Drive',
  units: [unit('up', 'Upstairs'), unit('b2', 'B')],
};
const PLACES = [FOURTH, CEDAR, OAK];
const found = (words: string, places = PLACES) => {
  const { value, rest } = placesIn(words, places);
  return [value.map(({ place, unitId }) => [place.propertyId, unitId].filter(Boolean).join(' ')), rest];
};

describe('a rental in a few words', () => {
  it.each([
    ['84.12 Home Depot, Cedar', ['cedar'], '84.12 Home Depot'],
    ['keys for the Cedar townhouse', ['cedar'], 'keys'],
    ['keys at 88 Bend Ln', ['cedar'], 'keys'],
    ['1204 Fourth St, unit B leaks', ['fourth b'], 'leaks'],
    ['the sink leaks at Fourth B', ['fourth b'], 'the sink leaks'],
    ['Oakline upstairs leaks', ['oak up'], 'leaks'],
    ['the sink leaks in Apt. A', ['fourth a'], 'the sink leaks'],
    ['unit B leaks', ['fourth b', 'oak b2'], 'leaks'],
    ['plumber for unit A toilet', ['fourth a'], 'plumber for toilet'],
    ['yard work at Fourth and Cedar', ['fourth', 'cedar'], 'yard work'],
    ['Fourth Street B漏水', ['fourth b'], '漏水'],
  ])('finds the one in %s', (words, places, rest) => {
    expect(found(words)).toEqual([places, rest]);
  });

  it.each(['paint for the house', '88 for keys', 'unit Z leaks', 'a townhouse', 'a fourthly'])(
    'finds none in %s',
    (words) => {
      expect(found(words)).toEqual([[], words]);
    },
  );

  it('finds one with a Chinese name', () => {
    expect(found('雪松屋漏水', [{ ...CEDAR, name: '雪松屋' }])).toEqual([['cedar'], '漏水']);
  });
});

const rents = (id: string, ...names: string[]) => ({ id, tenants: names.map((name) => ({ name })) });
const MARCUS = rents('marcus', 'Marcus Bell');
const DANA = rents('dana', 'Dana Ruiz', 'Lee Ruiz');
const JOSE = rents('jose', 'José Núñez');
const BILL = rents('bill', 'Bill Harris');
const LEASES = [MARCUS, DANA, JOSE, BILL, rents('wang', '王伟')];
const named = (words: string, leases = LEASES) => {
  const { value, rest } = tenantsIn(words, leases);
  return [value.map(({ id }) => id), rest];
};

describe('a tenant in a few words', () => {
  it.each([
    ['Marcus paid 1450', ['marcus'], 'paid 1450'],
    ['marcus bell paid', ['marcus'], 'paid'],
    ['1450 from Marcus', ['marcus'], '1450'],
    ['Marcus’s sink leaks', ['marcus'], 'sink leaks'],
    ['Dana and Lee paid', ['dana'], 'paid'],
    ['Jose paid', ['jose'], 'paid'],
    ['Marcus付了1450', ['marcus'], '付了1450'],
    ['王伟付了1450', ['wang'], '付了1450'],
    ['Bill paid 900', ['bill'], 'paid 900'],
    ['900 from Bill', ['bill'], '900'],
    ['Bill Harris', ['bill'], ''],
  ])('finds who it is in %s', (words, ids, rest) => {
    expect(named(words)).toEqual([ids, rest]);
  });

  it.each(['water bill 84', 'the water bill paid', 'Marcusson 45', 'a bill'])(
    'finds nobody in %s',
    (words) => {
      expect(named(words)).toEqual([[], words]);
    },
  );

  it('finds everybody that a name fits', () => {
    expect(named('Marcus paid', [MARCUS, rents('other', 'Marcus Lee')])[0]).toEqual(['marcus', 'other']);
  });

  it('takes the one that more of the name fits', () => {
    expect(named('Marcus Lee paid', [MARCUS, DANA, rents('other', 'Marcus Lee')])[0]).toEqual(['other']);
  });
});
