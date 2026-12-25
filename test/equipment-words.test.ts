import { describe, expect, it } from 'vitest';
import {
  ageOf,
  EQUIPMENT_KINDS,
  type EquipmentKind,
  isUnderWarranty,
  mustBeReplaced,
  thingsFor,
  wearOf,
} from '../src/shared/equipment.ts';
import type { JobId } from '../src/shared/repairs.ts';
import { zh } from '../src/shared/zh.ts';

const TODAY = '2026-06-15';
const made = (madeOn: string | null, installedOn: string | null = null) => ({ madeOn, installedOn });

describe('how old something is', () => {
  it.each([
    ['only the year is known', made('2014'), 12],
    ['its month has come', made('2014-06'), 12],
    ['its month hasn’t come yet', made('2014-07'), 11],
    ['only the day it was put in is known', made(null, '2020-06-16'), 5],
    ['nobody knows', made(null), null],
    ['it’s from the future', made('2027'), 0],
  ])('is right when %s', (_, dates, age) => {
    expect(ageOf(dates, TODAY)).toBe(age);
  });
});

describe('whether it’s worn out', () => {
  it.each([
    ['2023', 'fine'],
    ['2018', 'getting_on'],
    ['2014', 'old'],
  ])('goes by how long most of them last: made in %s', (madeOn, wear) => {
    expect(wearOf({ kind: 'water_heater', ...made(madeOn) }, TODAY)).toBe(wear);
  });

  it('isn’t known for something without a usual age', () => {
    expect(wearOf({ kind: 'other', ...made('1990') }, TODAY)).toBeNull();
  });

  it('means a new one for smoke alarms after 10 years, and only for those', () => {
    const [alarm, fridge] = (['smoke_alarm', 'refrigerator'] as const).map((kind) =>
      mustBeReplaced({ kind, ...made('2010') }, TODAY),
    );
    expect([alarm, fridge]).toEqual([true, false]);
  });
});

it('is under warranty through its last day', () => {
  const until = (warrantyUntil: string | null) => isUnderWarranty({ warrantyUntil }, TODAY);
  expect([until(TODAY), until('2026-06-14'), until(null)]).toEqual([true, false, false]);
});

it('has a Chinese name for each kind', () => {
  const missing = Object.values(EQUIPMENT_KINDS).filter(({ label }) => !zh.fromServer[label]);
  expect(missing).toEqual([]);
});

describe('what a repair is about', () => {
  const house = (
    [
      'water_heater',
      'air_conditioner',
      'furnace',
      'refrigerator',
      'dishwasher',
      'washer',
      'garage_opener',
    ] as const
  ).map((kind) => ({ kind, unitId: null as string | null }));
  const about = (title: string, job: JobId | null = null): EquipmentKind[] =>
    thingsFor({ title, job, unitId: null }, house).map(({ kind }) => kind);

  it.each([
    ['Water heater leaks', ['water_heater']],
    ['No hot water', ['water_heater']],
    ['The AC blows warm air', ['air_conditioner']],
    ['Heat doesn’t come on', ['furnace']],
    ['Fridge is noisy', ['refrigerator']],
    ['Dishwasher won’t drain', ['dishwasher']],
    ['Garage door won’t close', ['garage_opener']],
    ['冰箱不冷了', ['refrigerator']],
    ['Fridge not cooling', ['refrigerator']],
    ['Washer smells like it’s heating up', ['washer']],
    ['No heating upstairs', ['furnace']],
    ['Light out in garage', []],
    ['Broken window', []],
    ['A black spot on the wall', []],
  ])('is in its title: “%s”', (title, kinds) => {
    expect(about(title)).toEqual(kinds);
  });

  it('is in the kind of work when the title doesn’t say', () => {
    expect(about('It’s cold in here', 'ac_repair')).toEqual(['air_conditioner', 'furnace']);
  });

  it('isn’t a guess when the kind of work could be any appliance', () => {
    expect(about('It broke again', 'appliance_repair')).toEqual([]);
  });

  it('is in the same unit, or in one for the whole place', () => {
    // #given
    const heaters = [null, 'a', 'b'].map((unitId) => ({ kind: 'water_heater' as const, unitId }));
    // #when
    const found = thingsFor({ title: 'Water heater leaks', job: null, unitId: 'a' }, heaters);
    // #then
    expect(found.map(({ unitId }) => unitId)).toEqual([null, 'a']);
  });
});
