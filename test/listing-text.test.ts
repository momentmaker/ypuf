import { describe, expect, it } from 'vitest';
import { playbooks } from '../src/server/playbooks.ts';
import {
  listingAddress,
  listingFacts,
  listingGaps,
  listingText,
  listingWording,
  postingPrompt,
} from '../src/shared/listings.ts';
import type { Playbook } from '../src/shared/playbook.ts';
import type { Listing, ListingPhoto, PostingPackage } from '../src/shared/records.ts';

const TODAY = '2026-12-24';

const photo = (overrides: Partial<ListingPhoto> = {}): ListingPhoto => ({
  id: crypto.randomUUID(),
  name: 'front.jpg',
  contentType: 'image/jpeg',
  sizeBytes: 1000,
  ...overrides,
});

const place: Listing['place'] = {
  street: '100 Test Creek Dr',
  city: 'Round Rock',
  state: 'TX',
  zip: '78664',
  kind: 'single_family',
  type: 'House',
  hasUnits: false,
  bedrooms: 3,
  bathrooms: 2,
  squareFeet: 1450,
  yearBuilt: 1998,
};

const listing = (overrides: Partial<Listing> = {}): Listing => ({
  id: 'b7d5a7a0-0000-4000-8000-000000000001',
  clusterId: 'c',
  propertyId: 'p',
  unitId: null,
  unit: null,
  status: 'draft',
  headline: 'Sunny three-bedroom by the creek',
  description: 'Fresh paint and a fenced yard.',
  rent: '1850.00',
  deposit: '1850.00',
  availableOn: '2027-01-15',
  isGuess: false,
  round: 1,
  isOpen: false,
  rules: null,
  signUrl: null,
  leaseMonths: 12,
  pets: 'Cats and small dogs, $300 deposit',
  parking: 'Two-car garage',
  laundry: 'Washer and dryer hookups',
  utilitiesIncluded: 'None',
  otherFacts: null,
  contact: 'Text 512-555-0100',
  createdAt: '2026-12-01T00:00:00.000Z',
  updatedAt: '2026-12-01T00:00:00.000Z',
  place,
  photos: [photo(), photo(), photo(), photo(), photo()],
  posts: [],
  ...overrides,
});

const neededIn = (one: Listing) =>
  listingGaps(one)
    .filter(({ isNeeded }) => isNeeded)
    .map(({ field }) => field);
const niceIn = (one: Listing) =>
  listingGaps(one)
    .filter(({ isNeeded }) => !isNeeded)
    .map(({ text }) => text);

describe('what’s missing before a listing can go up', () => {
  it('has nothing to say about a complete one', () => {
    expect(listingGaps(listing())).toEqual([]);
  });

  it.each<[string, Partial<Listing>]>([
    ['rent', { rent: null }],
    ['availableOn', { availableOn: null }],
    ['description', { description: null }],
    ['photos', { photos: [] }],
    ['place', { place: { ...place, bedrooms: null } }],
    ['place', { place: { ...place, bathrooms: null } }],
    ['unitId', { place: { ...place, hasUnits: true } }],
    ['description', { description: 'No kids.' }],
  ])('needs the %s', (field, changes) => {
    expect(neededIn(listing(changes))).toEqual([field]);
  });

  it('takes a studio, which has 0 bedrooms', () => {
    expect(neededIn(listing({ place: { ...place, bedrooms: 0 } }))).toEqual([]);
  });

  it('takes a deposit of 0', () => {
    expect(niceIn(listing({ deposit: '0.00' }))).toEqual([]);
  });

  it.each<[string, Partial<Listing>, string]>([
    [
      'a photo from an iPhone',
      { photos: [...listing().photos, photo({ name: 'a.heic', contentType: 'image/heic' })] },
      'a.heic',
    ],
    [
      'a photo over 10 MB',
      { photos: [...listing().photos, photo({ name: 'b.jpg', sizeBytes: 11_000_000 })] },
      'b.jpg',
    ],
    ['only a few photos', { photos: [photo()] }, 'a few more photos'],
    ['a phone number', { description: 'Call (512) 555-0100.' }, 'phone number'],
    ['an email address', { description: 'Write to me@example.com' }, 'email address'],
    ['a link', { headline: 'See www.example.org' }, 'link'],
    ['a vacation rental', { place: { ...place, kind: 'short_term' } }, 'vacation rentals'],
  ])('mentions %s, because Zillow minds', (_what, changes, words) => {
    expect(niceIn(listing(changes))).toEqual([expect.stringContaining(words)]);
  });

  it.each(['1,450 square feet, built in 1998.', 'Rent is $1,850.00 a month', '3 bed 2.5 bath'])(
    'doesn’t take “%s” for a phone number or a link',
    (description) => {
      expect(niceIn(listing({ description }))).toEqual([]);
    },
  );

  it('asks only to take it down once it’s rented', () => {
    // #given
    const post = { id: '1', url: null, postedOn: '2026-12-01' };
    const posts = [
      { ...post, site: 'Zillow', takenDownOn: null },
      { ...post, site: 'Nextdoor', takenDownOn: '2026-12-20' },
    ];
    // #when
    const gaps = listingGaps(listing({ status: 'closed', rent: null, posts }));
    // #then
    expect(gaps).toEqual([{ field: 'posts', isNeeded: true, text: 'Take it down on Zillow.' }]);
  });
});

describe('checking the wording of a whole listing', () => {
  it('says which part the words are in', () => {
    const flags = listingWording(listing({ headline: 'Adults only', pets: 'No service animals' }));
    expect(flags.map(({ field, words }) => [field, words])).toEqual([
      ['headline', 'Adults only'],
      ['pets', 'No service animals'],
    ]);
  });
});

describe('how a listing reads', () => {
  it('has the unit in its address', () => {
    expect(listingAddress(listing({ unit: 'B' }))).toBe('100 Test Creek Dr, Unit B, Round Rock, TX 78664');
  });

  it('says what a renter wants to know, in words', () => {
    expect(listingFacts(listing(), TODAY)).toEqual([
      { label: 'Rent', value: '$1,850 a month' },
      { label: 'Deposit', value: '$1,850' },
      { label: 'Available', value: 'January 15, 2027' },
      { label: 'Lease', value: '12 months' },
      { label: 'Kind of home', value: 'House' },
      { label: 'Bedrooms', value: '3' },
      { label: 'Bathrooms', value: '2' },
      { label: 'Square feet', value: '1,450' },
      { label: 'Year built', value: '1998' },
      { label: 'Pets', value: 'Cats and small dogs, $300 deposit' },
      { label: 'Parking', value: 'Two-car garage' },
      { label: 'Laundry', value: 'Washer and dryer hookups' },
      { label: 'Utilities included', value: 'None' },
      { label: 'Contact', value: 'Text 512-555-0100' },
    ]);
  });

  it.each<[Partial<Listing>, { label: string; value: string }]>([
    [{ availableOn: TODAY }, { label: 'Available', value: 'Now' }],
    [{ leaseMonths: 1 }, { label: 'Lease', value: 'Month to month' }],
    [{ rent: '1850.50' }, { label: 'Rent', value: '$1,850.50 a month' }],
    [{ place: { ...place, bedrooms: 0 } }, { label: 'Bedrooms', value: 'Studio' }],
  ])('turns %o into plain words', (changes, fact) => {
    expect(listingFacts(listing(changes), TODAY)).toContainEqual(fact);
  });
});

describe('the prompt for the owner’s AI', () => {
  const posting = (changes: Partial<PostingPackage> = {}): PostingPackage => {
    const one = listing();
    return {
      listingId: one.id,
      address: listingAddress(one),
      headline: one.headline,
      description: one.description,
      facts: listingFacts(one, TODAY),
      photos: [photo({ name: 'front.jpg' }), photo({ name: 'kitchen.jpg' })].map((p) => ({
        ...p,
        url: 'https://x',
      })),
      allPhotosUrl: 'https://x',
      posts: [],
      gaps: [],
      wording: [],
      playbook: playbooks.get('zillow') as Playbook,
      rules: ['Never pay.'],
      afterwards: 'Record it.',
      ...changes,
    };
  };

  it('works for an AI that is connected', () => {
    expect(postingPrompt(posting())).toContain(
      `call get_posting_package with listingId ${listing().id} and playbook zillow`,
    );
  });

  it('works for an AI that isn’t, because everything is in it', () => {
    const prompt = postingPrompt(posting());
    for (const words of [listingText(posting()), '1. front.jpg\n2. kitchen.jpg', '- Never pay.', 'CAPTCHA']) {
      expect(prompt).toContain(words);
    }
  });

  it('says what is still missing, but not what would only be nice', () => {
    // #given
    const gaps = [
      { field: 'rent', isNeeded: true, text: 'Set the rent.' },
      { field: 'pets', isNeeded: false, text: 'Say whether pets are OK.' },
    ];
    // #when
    const prompt = postingPrompt(posting({ gaps }));
    // #then
    expect(prompt).toContain('STILL MISSING, SO ASK ME\n- Set the rent.\n\n');
  });

  it('leaves out the list of photos when there are none', () => {
    expect(postingPrompt(posting({ photos: [] }))).not.toContain('PHOTOS, IN THIS ORDER');
  });
});
