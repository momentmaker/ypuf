import { describe, expect, it } from 'vitest';
import { costThing, repairThing, vendorThing } from '../../src/client/pictures.ts';
import type { CategoryId } from '../../src/shared/categories.ts';
import type { Repair } from '../../src/shared/repairs.ts';

describe('the picture of what broke', () => {
  const repair = (title: string, job: Repair['job'] = null) => ({ title, job });

  it.each([
    ['tank', repair('Old one needs replacing', 'water_heater_new')],
    ['sink', repair('Water under the kitchen sink')],
    ['bug', repair('厨房有蟑螂')],
    // What the owner said it is beats the words.
    ['door', repair('The one by the window', 'door')],
    ['toolbox', repair('It makes a noise')],
  ])('is a %s', (thing, one) => {
    expect(repairThing(one)).toBe(thing);
  });
});

describe('the picture of whoever fixes it', () => {
  it.each([
    ['sink', 'Bluebonnet Plumbing', 'Plumber'],
    ['ac', 'Hill Country Air', 'AC and heat'],
    ['bulb', 'Sparks', 'Electrician'],
    ['tree', 'Green Thumb', 'Lawn care'],
    ['sink', 'Johnson & Sons Plumbing', null],
    ['ac', '老王', '空调'],
    ['toolbox', 'Ray Whitlock', 'Handyman'],
    ['toolbox', 'Aunt May', null],
  ])('is a %s for %s', (thing, name, trade) => {
    expect(vendorThing({ name, trade })).toBe(thing);
  });
});

describe('the picture of what money went to', () => {
  it.each<[string, CategoryId, string]>([
    ['bank', 'mortgage_interest', 'Mortgage'],
    ['courthouse', 'taxes', 'Property tax'],
    ['umbrella', 'insurance', 'Landlord insurance'],
    ['fence', 'other', 'HOA dues'],
    ['fence', 'supplies', 'Fence boards'],
    ['ac', 'improvement', 'New AC'],
    ['bug', 'cleaning_maintenance', 'Ants in the kitchen'],
    ['broom', 'cleaning_maintenance', 'Hauling'],
    ['house', 'improvement', 'Porch'],
    // Insurance for a house with a pool isn't a repair of the roof.
    ['umbrella', 'insurance', 'Roof and flood policy'],
    ['receipt', 'other', 'Postage'],
  ])('is a %s for %s: %s', (thing, category, words) => {
    expect(costThing(category, words)).toBe(thing);
  });
});
