import { describe, expect, it } from 'vitest';
import { dayIn } from '../../../src/client/box/days.ts';
import { placesIn, tenantsIn } from '../../../src/client/box/named.ts';
import { type Piece, unmarked } from '../../../src/client/box/piece.ts';
import { amountIn, paidWithIn } from '../../../src/client/box/prices.ts';

/** The words that are left, without the marks of what stood there. */
const plain = <Value>({ value, rest }: Piece<Value>) => ({ value, rest: unmarked(rest) });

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
    ['paid Saturday', '2026-12-26', 'paid'],
    ['comes next Friday', '2027-01-01', 'comes'],
    ['下周五来', '2027-01-01', '来'],
    ['周六付了', '2026-12-26', '付了'],
    ['paid 3 days ago', '2026-12-23', 'paid'],
    ['paid two weeks ago', '2026-12-12', 'paid'],
    ['3天前付了', '2026-12-23', '付了'],
    ['上个月底 Home Depot', '2026-11-30', 'Home Depot'],
    ['3/4 plywood 45 Home Depot 12/20', '2026-12-20', '3/4 plywood 45 Home Depot'],
    ['paid 1450 Dec 1 2025', '2025-12-01', 'paid 1450'],
    ['moved out Dec 1 2025', '2025-12-01', 'moved out'],
    ['plumber 120 January 5', '2027-01-05', 'plumber 120'],
    ['plumber 120 June 5', '2026-06-05', 'plumber 120'],
    ['12/20 Home Depot', '2026-12-20', 'Home Depot'],
    ['12/20 lumber 45', '2026-12-20', 'lumber 45'],
    ['12/1 rent 1450', '2026-12-01', 'rent 1450'],
    ['84.12 on the 20th Home Depot', '2026-12-20', '84.12 Home Depot'],
    ['180 on the 20th Stanley Steemer', '2026-12-20', '180 Stanley Steemer'],
    ['paid $1,450 on Dec 1 2019', '2019-12-01', 'paid $1,450'],
    ['Marcus 昨天付了', '2026-12-25', 'Marcus 付了'],
    ['12月3日付了', '2026-12-03', '付了'],
    ['周一付了', '2026-12-21', '付了'],
  ])('reads %s as %s', (words, day, rest) => {
    expect(plain(dayIn(words, TODAY, 'past'))).toEqual({ value: day, rest });
  });

  it.each([
    ['leaves January 15', '2027-01-15'],
    ['leaves on the 28th', '2026-12-28'],
    ['leaves at the end of January', '2027-01-31'],
    ['leaves end of February', '2027-02-28'],
    ['leaves at the end of the month', '2026-12-31'],
    ['1月底搬走', '2027-01-31'],
    ['下月底到期', '2027-01-31'],
    ['下个月底到期', '2027-01-31'],
    ['月底到期', '2026-12-31'],
    ['leaves on the 3rd', '2027-01-03'],
    ['leaves Monday', '2026-12-28'],
    ['leaves tomorrow', '2026-12-27'],
    ['due 1/5', '2027-01-05'],
    ['due Feb 1 2028', '2028-02-01'],
  ])('looks ahead when that is what is meant: %s', (words, day) => {
    expect(dayIn(words, TODAY, 'next').value).toBe(day);
  });

  it.each([
    'Marcus paid 1450',
    'paid on February 30',
    'the sun room',
    '2 of 3 keys',
    'a may pole',
    '3/4 plywood 45',
    '7/16 OSB 84',
    '5/16 bolts 12.50',
    'paint the 2nd home 300',
    '3/4 inches copper pipe',
    '1/2 gallon paint',
    'the toilet on the 2nd floor leaks',
    'paint the 2nd bedroom',
    '1/2 inch pipe',
  ])('finds none in %s', (words) => {
    expect(plain(dayIn(words, TODAY, 'past'))).toEqual({ value: null, rest: words });
  });
});

describe('the day of a bill', () => {
  it.each([
    ['HOA due 12/20', '2026-12-20'],
    ['HOA due 1/5', '2027-01-05'],
    ['HOA due September 1', '2027-09-01'],
    ['HOA due the 20th', '2027-01-20'],
  ])('can have just gone by: %s', (words, day) => {
    expect(dayIn(words, TODAY, 'due').value).toBe(day);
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
    ['3 keys 12', '12', '3 keys'],
    ['.99 screws', '0.99', 'screws'],
    ['HOA 2026 320', '320', 'HOA 2026'],
    ['paid 2026', '2026', 'paid'],
    ['2 filters 30 Lowe’s', '30', '2 filters Lowe’s'],
    ['45 for 2 keys', '45', 'for 2 keys'],
    ['4 smoke alarms 60', '60', '4 smoke alarms'],
    ['45 keys', '45', 'keys'],
    ['January 2027 rent 1450', '1450', 'January 2027 rent'],
    ['7 days, 84 dollars', '84', '7 days'],
  ])('reads %s as %s', (words, amount, rest) => {
    expect(plain(amountIn(words))).toEqual({ value: amount, rest });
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
    '5125550110',
    'plumber 5125550110',
    'rent for January 2027',
    'Home Depot in 2026',
    'property tax 2026',
    '84,12 Home Depot',
    '1,50',
    '$12345678901',
    '12,345,678,901',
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
    ['background check 40', null, 'background check 40'],
    ['HVAC check 89', null, 'HVAC check 89'],
    ['paid by check 1200', 'check', 'paid 1200'],
    ['paid check #1042', 'check 1042', 'paid'],
    ['plumber check 1042 240', 'check 1042', 'plumber 240'],
    ['HVAC check 89 2 units', null, 'HVAC check 89 2 units'],
    ['check 1050 to Bluebonnet Plumbing 180', 'check 1050', 'to Bluebonnet Plumbing 180'],
    ['paid with check 1042, 1450', 'check 1042', 'paid 1450'],
  ])('reads %s as %s', (words, note, rest) => {
    expect(plain(paidWithIn(words))).toEqual({ value: note, rest });
  });
});

const unit = (id: string, name: string) => ({ id, name });
const BLUE = {
  propertyId: 'blue',
  clusterId: 'c',
  name: 'Blue door house',
  street: '18 Water Street',
  units: [unit('back', 'Back'), unit('n101', '101'), unit('n102', '102')],
};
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
  const { value, rest } = plain(placesIn(words, places));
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
    ['AC unit leaks at Fourth Street unit B', ['fourth b'], 'AC unit leaks'],
    ['AC unit broke in unit A', ['fourth a'], 'AC unit broke'],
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

  it.each([
    ['Home Depot 1101.50', [], 'Home Depot 1101.50'],
    ['Home Depot 101.50', [], 'Home Depot 101.50'],
    ['backsplash 300', [], 'backsplash 300'],
    ['back door lock 45', [], 'back door lock 45'],
    ['water heater leaks', [], 'water heater leaks'],
    ['180 for water heater', [], '180 for water heater'],
    ['door lock 45', [], 'door lock 45'],
    ['keys 45, Water', ['blue'], 'keys 45'],
    ['the sink leaks at Water Street', ['blue'], 'the sink leaks'],
    ['the sink leaks at Blue door house', ['blue'], 'the sink leaks'],
    ['Water Street back leaks', ['blue back'], 'leaks'],
    ['Water Street 101 paid 900', ['blue n101'], 'paid 900'],
    ['Water Street 2 filters 30', ['blue'], '2 filters 30'],
    ['unit 102 leaks', ['blue n102'], 'leaks'],
  ])('leaves everyday words and numbers alone in “%s”', (words, places, rest) => {
    expect(found(words, [BLUE])).toEqual([places, rest]);
  });

  it.each([
    ['at Fourth a pipe burst', ['fourth'], 'a pipe burst'],
    ['Fourth A leaks', ['fourth a'], 'leaks'],
    ['the sink leaks at fourth a', ['fourth a'], 'the sink leaks'],
    ['fourth a paid 1450', ['fourth a'], 'paid 1450'],
    ['Cedar mulch 40 Oakline', ['oak'], 'Cedar mulch 40'],
    ['cedar boards 40 at Oakline', ['oak'], 'cedar boards 40'],
  ])('knows a unit from a small word in “%s”', (words, places, rest) => {
    expect(found(words)).toEqual([places, rest]);
  });

  it('doesn’t take a store for a rental', () => {
    const { value, rest } = placesIn('Cedar Park Supply 200', PLACES, ['Cedar Park Supply']);
    expect([value, rest]).toEqual([[], 'Cedar Park Supply 200']);
  });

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
  const { value, rest } = plain(tenantsIn(words, leases));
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

  it.each([
    ['Johnson Plumbing 200', []],
    ['Johnson & Sons Roofing 200', []],
    ['Johnson paid 200', ['johnson']],
  ])('knows a company from a tenant in “%s”', (words, ids) => {
    expect(named(words, [rents('johnson', 'Dana Johnson')])[0]).toEqual(ids);
  });

  it('knows a company that the owner paid before', () => {
    const { value } = tenantsIn('Bell Mowing 60', LEASES, ['Bell Mowing']);
    expect(value).toEqual([]);
  });

  it('still knows a tenant who got paid once', () => {
    const { value } = tenantsIn('Marcus Bell paid 1450', LEASES, ['Marcus Bell']);
    expect(value).toEqual([MARCUS]);
  });

  it.each([
    ['paid for an outlet 84', []],
    ['an outlet sparks', []],
    ['An paid 1450', ['an']],
    ['An Tran', ['an']],
    ['An 1450', ['an']],
    ['An’s sink leaks', ['an']],
  ])('knows a small word from a name in “%s”', (words, ids) => {
    expect(named(words, [rents('an', 'An Tran')])[0]).toEqual(ids);
  });

  it('finds everybody that a name fits', () => {
    expect(named('Marcus paid', [MARCUS, rents('other', 'Marcus Lee')])[0]).toEqual(['marcus', 'other']);
  });

  it('takes the one that more of the name fits', () => {
    expect(named('Marcus Lee paid', [MARCUS, DANA, rents('other', 'Marcus Lee')])[0]).toEqual(['other']);
  });
});
