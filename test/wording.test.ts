import { describe, expect, it } from 'vitest';
import { checkWording } from '../src/shared/wording.ts';

const wordsIn = (text: string) => checkWording(text).map(({ words }) => words);

describe('wording that says who may live there', () => {
  it.each([
    // Families with children
    ['Quiet duplex, no children please.', 'no children'],
    ['Sorry, no kids.', 'no kids'],
    ['Adults only building.', 'Adults only'],
    ['Perfect for a young couple!', 'Perfect for a young couple'],
    ['Ideal for singles and professionals', 'Ideal for singles'],
    ['mature tenants preferred', 'mature tenants'],
    ['Great for empty-nesters', 'empty-nesters'],
    ['One child max', 'One child max'],
    ['Maximum 2 children', 'Maximum 2 children'],
    ['Married couples only', 'Married couples only'],
    ['Sin niños, por favor', 'Sin niños'],
    ['Solo adultos', 'Solo adultos'],
    // Disability
    ['No wheelchairs', 'No wheelchairs'],
    ['Must be able-bodied', 'able-bodied'],
    ['Not suitable for disabled renters', 'Not suitable for disabled'],
    ['Must be capable of independent living', 'independent living'],
    ['No service animals', 'No service animals'],
    // Religion
    ['A good Christian home', 'Christian home'],
    ['No Muslims', 'No Muslims'],
    ['Catholic family preferred', 'Catholic family'],
    // Race and national origin
    ['white family home', 'white family'],
    ['no Irish', 'no Irish'],
    ['In a Hispanic neighborhood', 'Hispanic neighborhood'],
    ['English speakers only', 'English speakers only'],
    ['Must speak English', 'Must speak English'],
    ['No immigrants', 'No immigrants'],
    // Sex
    ['Females only', 'Females only'],
    ['Male tenant wanted', 'Male tenant'],
    ['No men', 'No men'],
    ['Solo mujeres', 'Solo mujeres'],
  ])('flags “%s”', (text, words) => {
    // #when
    const flags = checkWording(text);
    // #then
    expect(flags).toMatchObject([{ words, level: 'change' }]);
  });

  it.each([
    ['55+ community', '55+'],
    ['Seniors only', 'Seniors only'],
    ['Great for families', 'Great for families'],
    ['A family-friendly street', 'family-friendly'],
    ['Female roommate wanted', 'Female roommate'],
    ['No emotional support animals', 'No emotional support animals'],
    ['No pets, no exceptions', 'No pets, no exceptions'],
    ['No Section 8', 'No Section 8'],
    ['We do not accept housing vouchers', 'do not accept housing vouchers'],
    ['US citizens only', 'citizens only'],
    ['Handicap ramp at the back', 'Handicap'],
  ])('asks the owner to look again at “%s”', (text, words) => {
    expect(checkWording(text)).toMatchObject([{ words, level: 'look' }]);
  });
});

describe('wording that describes the place', () => {
  it.each([
    'Big family room and a master bedroom with a walk-in closet',
    'Walking distance to the bus stop, the park, and St. Mary’s church',
    'Single-family home with a mother-in-law suite',
    'Single family house on a quiet street in a desirable neighborhood',
    'Bachelor apartment, fourth-floor walk-up, great view',
    'White cabinets, black appliances, no white carpet',
    'White home with black shutters and a black family-size fridge',
    'Spanish tile roof, a Chinese elm out front, on Indian Creek Dr',
    'Wheelchair ramp and an accessible bathroom',
    'No smoking. No pets. Two bedrooms.',
    'Cats and dogs welcome with a $300 pet deposit',
    'Near good schools and jogging trails',
    'Two child-size swings and a kids’ playground next door',
    'Apartment complex with a chapel; kosher meals available',
    'Merry Christmas from our family to yours',
    'French doors, English garden, Dutch oven',
    'One bedroom, one bath, 55 square feet of closet',
    'No application fee',
  ])('leaves “%s” alone', (text) => {
    expect(wordsIn(text)).toEqual([]);
  });
});

describe('what a flag says', () => {
  it('points at the words, so the page can show where they are', () => {
    // #given
    const text = 'Lovely yard. No children, please.';
    // #when
    const [flag] = checkWording(text);
    // #then
    expect(flag && text.slice(flag.start, flag.end)).toBe('No children');
  });

  it('gives a reason, a better way to put it, and where the rule comes from', () => {
    const [flag] = checkWording('Adults only');
    expect(flag).toMatchObject({
      why: expect.stringContaining('children'),
      instead: expect.any(String),
      source: expect.stringMatching(/^https:\/\//),
    });
  });

  it('sees through curly quotes, capitals, and extra spaces', () => {
    expect(wordsIn('NO   CHILDREN')).toEqual(['NO   CHILDREN']);
    expect(wordsIn('no “children”')).toEqual([]);
  });

  it('lists every problem in the order it is written, and each one once', () => {
    expect(wordsIn('No kids. Christian home. Adults only, no kids.')).toEqual([
      'No kids',
      'Christian home',
      'Adults only',
      'no kids',
    ]);
  });

  it('has nothing to say about an empty text', () => {
    expect(wordsIn('')).toEqual([]);
  });

  it('stays quick on a long text made to be slow', () => {
    // #given
    const text = `perfect for a ${'very '.repeat(1000)}`;
    // #when
    const started = performance.now();
    checkWording(text);
    // #then
    expect(performance.now() - started).toBeLessThan(200);
  });
});
