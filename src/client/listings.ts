import { dayName, listOf, readAmount } from '../shared/format.ts';
import type { Listing, ListingDetail, ListingPhoto, Unit } from '../shared/records.ts';
import { plural, t } from '../shared/translate.ts';
import type { WordingFlag } from '../shared/wording.ts';
import { ApiError } from './api.ts';
import { plainAmount } from './rent.ts';

const TEXT_FIELDS = [
  'headline',
  'description',
  'pets',
  'parking',
  'laundry',
  'utilitiesIncluded',
  'otherFacts',
  'contact',
] as const;

export interface TypedListing extends Record<(typeof TEXT_FIELDS)[number], string> {
  unitId: string | null;
  rent: string;
  deposit: string;
  availableOn: string;
  isGuess: boolean;
  leaseMonths: string;
}

export function typedListing(listing: Listing): TypedListing {
  const text = Object.fromEntries(TEXT_FIELDS.map((field) => [field, listing[field] ?? '']));
  return {
    ...(text as Record<(typeof TEXT_FIELDS)[number], string>),
    unitId: listing.unitId,
    rent: listing.rent ?? '',
    deposit: listing.deposit ?? '',
    availableOn: listing.availableOn ?? '',
    isGuess: listing.isGuess,
    leaseMonths: listing.leaseMonths === null ? '' : String(listing.leaseMonths),
  };
}

function readListing(typed: TypedListing) {
  const text = Object.fromEntries(TEXT_FIELDS.map((field) => [field, typed[field].trim() || null]));
  return {
    ...(text as Record<(typeof TEXT_FIELDS)[number], string | null>),
    unitId: typed.unitId,
    rent: readAmount(typed.rent),
    deposit: readAmount(typed.deposit),
    availableOn: typed.availableOn || null,
    isGuess: typed.isGuess && typed.availableOn !== '',
    leaseMonths: Number(typed.leaseMonths) || null,
  };
}

export function listingFields(typed: TypedListing) {
  const fields = readListing(typed);
  if ((typed.rent.trim() && !fields.rent) || (typed.deposit.trim() && !fields.deposit)) {
    throw new ApiError('invalid_input', t`Write the amount like 1850 or 1850.50.`);
  }
  return fields;
}

/** Whether these are the words that are saved, however somebody typed the amounts. */
export function isSavedListing(typed: TypedListing, listing: Listing): boolean {
  const plain = (words: TypedListing) =>
    JSON.stringify({
      ...readListing(words),
      rent: plainAmount(words.rent),
      deposit: plainAmount(words.deposit),
    });
  return plain(typed) === plain(typedListing(listing));
}

/** The listing as it would be if the person saved now, for the preview. */
export function withTyped(listing: Listing, typed: TypedListing, units: Unit[]): Listing {
  const unit = units.find(({ id }) => id === typed.unitId);
  const { bedrooms, bathrooms, squareFeet } = unit ?? {};
  const place = {
    ...listing.place,
    ...(bedrooms == null ? {} : { bedrooms }),
    ...(bathrooms == null ? {} : { bathrooms }),
    ...(squareFeet == null ? {} : { squareFeet }),
  };
  return { ...listing, ...readListing(typed), unit: unit?.name ?? null, place };
}

export type Piece = { start: number; text: string; flag: WordingFlag | null };

/** Cuts a text where its flagged words begin and end, so that they can be marked. */
export function markFlags(text: string, flags: WordingFlag[]): Piece[] {
  const pieces: Piece[] = [];
  let at = 0;
  for (const flag of flags) {
    pieces.push({ start: at, text: text.slice(at, flag.start), flag: null });
    pieces.push({ start: flag.start, text: text.slice(flag.start, flag.end), flag });
    at = flag.end;
  }
  pieces.push({ start: at, text: text.slice(at), flag: null });
  return pieces.filter(({ text: words }) => words !== '');
}

/** Moves a photo one place earlier (-1) or later (1), and returns the ids in their new order. */
export function movePhoto(photos: ListingPhoto[], id: string, by: -1 | 1): string[] {
  const ids = photos.map((photo) => photo.id);
  const from = ids.indexOf(id);
  const other = ids[from + by];
  if (from === -1 || other === undefined) return ids;
  ids[from] = other;
  ids[from + by] = id;
  return ids;
}

/** Also has an ad for a home that's taken, as long as it's still up somewhere. */
export const openAds = (listings: ListingDetail[]): ListingDetail[] =>
  listings.filter(
    ({ status, isOpen, posts }) =>
      status !== 'closed' || isOpen || posts.some(({ takenDownOn }) => takenDownOn === null),
  );

export function statusWords({ status, posts, gaps, isOpen }: ListingDetail): string {
  const sites = posts.filter(({ takenDownOn }) => takenDownOn === null).map(({ site }) => site);
  const up = isOpen ? [...sites, t`your yard sign`] : sites;
  if (status === 'closed') return up.length > 0 ? t`Closed, but still up on ${listOf(up)}` : t`Closed`;
  if (up.length > 0) return t`Up on ${listOf(up)}`;
  const needed = gaps.filter(({ isNeeded }) => isNeeded).length;
  return needed > 0 ? t`Draft, ${plural(needed, 'thing')} to do` : t`Ready to post`;
}

export function postDays(
  { postedOn, takenDownOn }: { postedOn: string; takenDownOn: string | null },
  today: string,
): string {
  const start = dayName(postedOn, today);
  return takenDownOn === null ? t`Since ${start}` : t`${start} to ${dayName(takenDownOn, today)}`;
}
