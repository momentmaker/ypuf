import { unitWords } from './buildings.ts';
import { dollars } from './money.ts';
import type { Listing, PostingPackage } from './records.ts';
import { t } from './translate.ts';
import { checkWording, type WordingFlag } from './wording.ts';

const FEW_PHOTOS = 5;
const ZILLOW_PHOTO_TYPES = ['image/jpeg', 'image/png'];
const ZILLOW_PHOTO_BYTES = 10 * 1024 * 1024;
const NOT_ON_ZILLOW = ['short_term', 'commercial', 'land'];

const PHONE = /(?<!\d)(?:\+?1[ .-]?)?\(?\d{3}\)?[ .-]?\d{3}[ .-]?\d{4}(?!\d)/;
const EMAIL = /[^\s@]{1,64}@[^\s@]{1,255}\.[a-z]{2,}/i;
const LINK = /https?:\/\/|\bwww\.|\b[a-z0-9-]{1,63}\.(?:com|net|org)\b/i;

const WRITTEN = [
  'headline',
  'description',
  'pets',
  'parking',
  'laundry',
  'utilitiesIncluded',
  'otherFacts',
] as const;

type WrittenField = (typeof WRITTEN)[number];

export type ListingWording = WordingFlag & { field: WrittenField };

/** Something to add or fix. `field` is which part of the listing, or `place` for the property's own details. */
export interface ListingGap {
  field: string;
  /** Without it, sites turn the listing away. The rest only makes it better. */
  isNeeded: boolean;
  text: string;
}

export function listingAddress({ place, unit }: Pick<Listing, 'place' | 'unit'>): string {
  return [
    place.street,
    ...(unit === null ? [] : [unitWords(unit)]),
    place.city,
    `${place.state} ${place.zip}`,
  ].join(', ');
}

export function listingWording(listing: Pick<Listing, WrittenField>): ListingWording[] {
  return WRITTEN.flatMap((field) => checkWording(listing[field] ?? '').map((flag) => ({ field, ...flag })));
}

const quoted = (words: string[]) =>
  new Intl.ListFormat('en-US').format([...new Set(words)].map((one) => `“${one}”`));

const wordsToChange = (listing: Listing): ListingWording[] =>
  listingWording(listing).filter(({ level }) => level === 'change');

export function listingGaps(listing: Listing): ListingGap[] {
  if (listing.status === 'closed') return stillUp(listing);
  const { place, photos } = listing;
  const against = wordsToChange(listing);
  const wrongType = photos.filter(({ contentType }) => !ZILLOW_PHOTO_TYPES.includes(contentType));
  const tooBig = photos.filter(({ sizeBytes }) => sizeBytes >= ZILLOW_PHOTO_BYTES);
  const written = [listing.headline, listing.description].join(' ');

  const needed: [boolean, string, string][] = [
    [listing.rent === null, 'rent', t`Set the rent.`],
    [listing.availableOn === null, 'availableOn', t`Say when it’s available.`],
    [place.bedrooms === null, 'place', t`Say how many bedrooms it has.`],
    [place.bathrooms === null, 'place', t`Say how many bathrooms it has.`],
    [
      place.hasUnits && listing.unitId === null,
      'unitId',
      t`Say which unit, unless you’re renting out the whole place.`,
    ],
    [listing.description === null, 'description', t`Write a description.`],
    [photos.length === 0, 'photos', t`Add photos.`],
    [against.length > 0, against[0]?.field ?? '', t`Change ${quoted(against.map(({ words }) => words))}.`],
  ];
  const better: [boolean, string, string][] = [
    [listing.headline === null, 'headline', t`Write a headline.`],
    [listing.deposit === null, 'deposit', t`Say how much the deposit is, even if it’s 0.`],
    [listing.leaseMonths === null, 'leaseMonths', t`Say how long the lease is.`],
    [place.squareFeet === null, 'place', t`Add the square feet.`],
    [listing.pets === null, 'pets', t`Say whether pets are OK.`],
    [listing.parking === null, 'parking', t`Say where to park.`],
    [listing.laundry === null, 'laundry', t`Say whether there’s a washer and dryer.`],
    [
      listing.utilitiesIncluded === null,
      'utilitiesIncluded',
      t`Say which utilities the rent includes, if any.`,
    ],
    [
      photos.length > 0 && photos.length < FEW_PHOTOS,
      'photos',
      t`Add a few more photos: the front, the kitchen, the bath, and each bedroom.`,
    ],
    [
      wrongType.length > 0,
      'photos',
      t`Zillow doesn’t take these kinds of photos. Save them as JPG first: ${quoted(wrongType.map(({ name }) => name))}.`,
    ],
    [
      tooBig.length > 0,
      'photos',
      t`Zillow takes photos under 10 MB. Make these smaller first: ${quoted(tooBig.map(({ name }) => name))}.`,
    ],
    [
      PHONE.test(written) || EMAIL.test(written) || LINK.test(written),
      'description',
      t`Take the phone number, email address, or link out of the wording. Zillow doesn’t allow them there.`,
    ],
    [NOT_ON_ZILLOW.includes(place.kind), 'place', t`Zillow doesn’t take vacation rentals, shops, or land.`],
  ];
  const those = (gaps: [boolean, string, string][], isNeeded: boolean) =>
    gaps.filter(([isGap]) => isGap).map(([, field, text]) => ({ field, isNeeded, text }));
  return [...those(needed, true), ...those(better, false)];
}

/** What the sign can't do without. Photos and a description can come later, because somebody may still live there. */
export function gapsForSign(listing: Listing): Pick<ListingGap, 'field' | 'text'>[] {
  const { rent, availableOn, contact } = listing;
  const against = wordsToChange(listing);
  const gaps: [boolean, string, string][] = [
    [rent === null, 'rent', t`Set the rent.`],
    [availableOn === null, 'availableOn', t`Say when it’s available.`],
    [contact === null, 'contact', t`Say how to reach you.`],
    [against.length > 0, against[0]?.field ?? '', t`Change ${quoted(against.map(({ words }) => words))}.`],
  ];
  return gaps.flatMap(([isGap, field, text]) => (isGap ? [{ field, text }] : []));
}

function stillUp({ posts }: Listing): ListingGap[] {
  return posts
    .filter(({ takenDownOn }) => takenDownOn === null)
    .map(({ site }) => ({ field: 'posts', isNeeded: true, text: t`Take it down on ${site}.` }));
}

export const wholeDollars = (amount: string) => dollars(amount).replace(/\.00$/, '');

function dayWords(date: string): string {
  return new Date(date).toLocaleDateString('en-US', { dateStyle: 'long', timeZone: 'UTC' });
}

function leaseWords(months: number): string {
  return months === 1 ? 'Month to month' : `${months} months`;
}

/** Cleaning and repairs take the time they take, so a guess never looks like a promise. */
function readyWords(day: string, isGuess: boolean, today: string): string {
  if (isGuess) return day <= today ? 'Soon' : `Around ${dayWords(day)}`;
  return day <= today ? 'Now' : dayWords(day);
}

type Described = Pick<
  Listing,
  | 'place'
  | 'rent'
  | 'deposit'
  | 'availableOn'
  | 'isGuess'
  | 'leaseMonths'
  | 'pets'
  | 'parking'
  | 'laundry'
  | 'utilitiesIncluded'
  | 'otherFacts'
  | 'contact'
>;

/** What a renter wants to know, in the order they ask. Leaves out what nobody filled in. */
export function listingFacts(listing: Described, today: string): { label: string; value: string }[] {
  const { place } = listing;
  const some = <Value>(value: Value | null, words: (value: Value) => string) =>
    value === null ? null : words(value);
  const facts: [string, string | null][] = [
    ['Rent', some(listing.rent, (rent) => `${wholeDollars(rent)} a month`)],
    ['Deposit', some(listing.deposit, wholeDollars)],
    ['Available', some(listing.availableOn, (day) => readyWords(day, listing.isGuess, today))],
    ['Lease', some(listing.leaseMonths, leaseWords)],
    ['Kind of home', place.type],
    ['Bedrooms', some(place.bedrooms, (count) => (count === 0 ? 'Studio' : String(count)))],
    ['Bathrooms', some(place.bathrooms, String)],
    ['Square feet', some(place.squareFeet, (feet) => feet.toLocaleString('en-US'))],
    ['Year built', some(place.yearBuilt, String)],
    ['Pets', listing.pets],
    ['Parking', listing.parking],
    ['Laundry', listing.laundry],
    ['Utilities included', listing.utilitiesIncluded],
    ['Good to know', listing.otherFacts],
    ['Contact', listing.contact],
  ];
  return facts.flatMap(([label, value]) => (value === null ? [] : [{ label, value }]));
}

/** The whole listing as plain text, to paste anywhere. */
export function listingText(
  listing: Pick<PostingPackage, 'headline' | 'address' | 'description' | 'facts'>,
): string {
  const facts = listing.facts.map(({ label, value }) => `${label}: ${value}`).join('\n');
  return [listing.headline, listing.address, listing.description, facts].filter(Boolean).join('\n\n');
}

const bullets = (items: string[]) => items.map((item) => `- ${item}`).join('\n');
const numbered = (items: string[]) => items.map((item, i) => `${i + 1}. ${item}`).join('\n');

/** What the owner gives their AI, whether it's connected to ypuf or not. */
export function postingPrompt(posting: PostingPackage): string {
  const { playbook } = posting;
  const parts: [string | null, string][] = [
    [
      null,
      `Help me post my rental on ${playbook.title}. I’m the owner, and I’ll sign in to the site myself.`,
    ],
    [
      null,
      `If you’re connected to ypuf, first call get_posting_package with listingId ${posting.listingId} and playbook ${playbook.id}. It has the latest version of all this, and read_file shows you the photos. If you aren’t, use what’s below, and I’ll give you the photos.`,
    ],
    [null, 'If you can’t use a browser, tell me what to type, one section at a time.'],
    ['RULES', bullets([...posting.rules, ...playbook.rules])],
    ['THE LISTING', listingText(posting)],
    [
      'STILL MISSING, SO ASK ME',
      bullets(posting.gaps.filter(({ isNeeded }) => isNeeded).map(({ text }) => text)),
    ],
    ['PHOTOS, IN THIS ORDER', numbered(posting.photos.map(({ name }) => name))],
    ['WHAT YOU NEED', bullets(playbook.needs)],
    ['STEPS', numbered(playbook.start ? [`Start at ${playbook.start}`, ...playbook.steps] : playbook.steps)],
    ['ASK ME', bullets(playbook.ask)],
    ['STOP AND TELL ME WHEN', bullets(playbook.stop)],
    ['WHEN IT’S UP', posting.afterwards],
  ];
  return parts
    .filter(([, text]) => text !== '')
    .map(([heading, text]) => (heading === null ? text : `${heading}\n${text}`))
    .join('\n\n');
}
