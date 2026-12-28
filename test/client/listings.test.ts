import { describe, expect, it } from 'vitest';
import {
  isSavedListing,
  listingFields,
  markFlags,
  movePhoto,
  postDays,
  statusWords,
  typedListing,
  withTyped,
} from '../../src/client/listings.ts';
import type { ListingDetail, ListingPhoto, Unit } from '../../src/shared/records.ts';
import { checkWording } from '../../src/shared/wording.ts';

const TODAY = '2026-12-24';

const listing = (overrides: Partial<ListingDetail> = {}): ListingDetail => ({
  id: 'l',
  clusterId: 'c',
  propertyId: 'p',
  unitId: null,
  unit: null,
  status: 'draft',
  headline: 'By the creek',
  description: null,
  rent: '1850.00',
  deposit: null,
  availableOn: '2027-01-15',
  isGuess: false,
  isOpen: false,
  rules: null,
  signUrl: null,
  leaseMonths: 12,
  pets: null,
  parking: null,
  laundry: null,
  utilitiesIncluded: null,
  otherFacts: null,
  contact: null,
  createdAt: '',
  updatedAt: '',
  place: {
    street: '9 Elm St',
    city: 'Austin',
    state: 'TX',
    zip: '78701',
    kind: 'multi_family',
    type: 'Duplex',
    hasUnits: true,
    bedrooms: 5,
    bathrooms: 3,
    squareFeet: 2400,
    yearBuilt: 1990,
  },
  photos: [],
  posts: [],
  gaps: [],
  wording: [],
  ...overrides,
});

const unit: Unit = { id: 'a', name: 'A', bedrooms: 2, bathrooms: null, squareFeet: null };

const post = (site: string, takenDownOn: string | null = null) => ({
  id: site,
  site,
  url: null,
  postedOn: '2026-12-03',
  takenDownOn,
});

describe('typing a listing', () => {
  it('sends back what was loaded when nothing changed', () => {
    const { headline, rent, availableOn, leaseMonths, description } = listing();
    expect(listingFields(typedListing(listing()))).toMatchObject({
      headline,
      rent,
      availableOn,
      leaseMonths,
      description,
      deposit: null,
    });
  });

  it('reads amounts the way people write them', () => {
    const typed = { ...typedListing(listing()), rent: '$1,900', deposit: '0' };
    expect(listingFields(typed)).toMatchObject({ rent: '1900', deposit: '0' });
  });

  it('refuses an amount it can’t read, but the preview only leaves it out', () => {
    // #given
    const typed = { ...typedListing(listing()), rent: 'about 1900' };
    // #then
    expect(() => listingFields(typed)).toThrow('Write the amount like');
    expect(withTyped(listing(), typed, []).rent).toBeNull();
  });

  it('previews the unit that was chosen, with the property’s size where the unit doesn’t say', () => {
    const preview = withTyped(listing(), { ...typedListing(listing()), unitId: 'a' }, [unit]);
    expect(preview).toMatchObject({ unit: 'A', place: { bedrooms: 2, bathrooms: 3, squareFeet: 2400 } });
  });
});

describe('marking wording', () => {
  it('cuts the text around each flag and loses nothing', () => {
    // #given
    const text = 'Nice yard. No kids. Adults only.';
    // #when
    const pieces = markFlags(text, checkWording(text));
    // #then
    expect(pieces.map((piece) => piece.text).join('')).toBe(text);
    expect(pieces.filter(({ flag }) => flag).map((piece) => piece.text)).toEqual(['No kids', 'Adults only']);
  });

  it('leaves a text without flags in one piece, and an empty one in none', () => {
    expect(markFlags('Nice yard.', [])).toEqual([{ start: 0, text: 'Nice yard.', flag: null }]);
    expect(markFlags('', [])).toEqual([]);
  });
});

describe('putting photos in order', () => {
  const photos = ['a', 'b', 'c'].map(
    (id): ListingPhoto => ({
      id,
      name: id,
      contentType: 'image/jpeg',
      sizeBytes: 1,
    }),
  );

  it.each([
    ['b', -1, ['b', 'a', 'c']],
    ['b', 1, ['a', 'c', 'b']],
    ['a', -1, ['a', 'b', 'c']],
    ['c', 1, ['a', 'b', 'c']],
    ['gone', 1, ['a', 'b', 'c']],
  ] as const)('moves %s by %i', (id, by, order) => {
    expect(movePhoto(photos, id, by)).toEqual(order);
  });
});

describe('where a listing stands, in a few words', () => {
  const needed = { field: 'rent', isNeeded: true, text: '' };
  it.each<[Partial<ListingDetail>, string]>([
    [{ gaps: [needed, { ...needed, isNeeded: false }] }, 'Draft, 1 thing to do'],
    [{}, 'Ready to post'],
    [{ status: 'posted', posts: [post('Zillow'), post('Nextdoor')] }, 'Up on Zillow and Nextdoor'],
    [{ status: 'closed', posts: [post('Zillow')] }, 'Closed, but still up on Zillow'],
    [{ status: 'closed', posts: [post('Zillow', '2026-12-20')] }, 'Closed'],
  ])('%#: %s', (changes, words) => {
    expect(statusWords(listing(changes))).toBe(words);
  });

  it('says how long a post was up', () => {
    expect(postDays(post('Zillow'), TODAY)).toBe('Since Dec 3');
    expect(postDays(post('Zillow', '2026-12-20'), TODAY)).toBe('Dec 3 to Dec 20');
  });
});

describe('whether an ad is saved', () => {
  const saved = listing({ rent: '2150.00', deposit: '2150.00', description: 'Two bedrooms.' });
  const typed = typedListing(saved);

  it.each([
    ['2150', 'without cents'],
    ['$2,150', 'with a dollar sign and a comma'],
    [' 2150.00 ', 'with spaces around it'],
  ])('is, with the rent typed as %j', (rent) => {
    // #when
    const isSaved = isSavedListing({ ...typed, rent }, saved);

    // #then
    expect(isSaved).toBe(true);
  });

  it('is not, with another rent', () => {
    // #when
    const isSaved = isSavedListing({ ...typed, rent: '2200' }, saved);

    // #then
    expect(isSaved).toBe(false);
  });

  it('is not, while the rent is something that is not an amount', () => {
    // #given
    const withoutRent = listing({ rent: null });

    // #when
    const isSaved = isSavedListing({ ...typedListing(withoutRent), rent: 'soon' }, withoutRent);

    // #then
    expect(isSaved).toBe(false);
  });

  it('is not, with other words', () => {
    // #when
    const isSaved = isSavedListing({ ...typed, description: 'Three bedrooms.' }, saved);

    // #then
    expect(isSaved).toBe(false);
  });
});
