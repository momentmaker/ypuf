import {
  type AboutGroup,
  type AdTerms,
  APPLICANT_CONSENT_VERSION,
  type ApplicationDetail,
  HOW_LONG,
  type HowLong,
  type PublicAd,
} from '../shared/applying.ts';
import { readAmount } from '../shared/format.ts';
import { listingAddress } from '../shared/listings.ts';
import { t } from '../shared/translate.ts';
import { ApiError, type MyPart } from './api.ts';
import { emptyLease, newTenant, type TypedLease } from './lease-draft.ts';

/** One adult's part as they type it. Empty text means not filled in. */
export interface TypedPart {
  name: string;
  phone: string;
  email: string;
  address: string;
  livedThere: string;
  rentNow: string;
  landlord: string;
  leaving: string;
  addressBefore: string;
  landlordBefore: string;
  income: string;
  incomeFrom: string;
  more: string;
}

/** What only the first of them says, for all. */
export interface TypedGroup {
  /** The other adults. */
  others: { key: string; name: string }[];
  people: string;
  pets: string;
  moveInOn: string;
}

export const emptyPart = (name = ''): TypedPart => ({
  name,
  phone: '',
  email: '',
  address: '',
  livedThere: '',
  rentNow: '',
  landlord: '',
  leaving: '',
  addressBefore: '',
  landlordBefore: '',
  income: '',
  incomeFrom: '',
  more: '',
});

export const emptyGroup = (): TypedGroup => ({ others: [], people: '', pets: '', moveInOn: '' });

const isHowLong = (typed: string): typed is HowLong => (HOW_LONG as readonly string[]).includes(typed);

/** Whoever moved in lately says where they lived before that. */
export const asksBefore = ({ livedThere }: TypedPart): boolean =>
  isHowLong(livedThere) && livedThere !== 'over_2';

const orNull = (typed: string): string | null => typed.trim() || null;

function amountIn(typed: string): string {
  const amount = readAmount(typed);
  if (amount === null || amount.startsWith('-')) {
    throw new ApiError('invalid_input', t`Write the amount like 1850 or 1850.50.`);
  }
  return amount;
}

export function partToSend(typed: TypedPart, signature: string): MyPart {
  const { livedThere } = typed;
  if (!isHowLong(livedThere)) throw new ApiError('invalid_input', t`Say how long you’ve lived there.`);
  return {
    name: typed.name.trim(),
    email: typed.email.trim(),
    phone: typed.phone.trim(),
    about: {
      address: typed.address.trim(),
      livedThere,
      rentNow: typed.rentNow.trim() === '' ? null : amountIn(typed.rentNow),
      landlord: orNull(typed.landlord),
      leaving: orNull(typed.leaving),
      before: asksBefore(typed)
        ? { address: typed.addressBefore.trim(), landlord: orNull(typed.landlordBefore) }
        : null,
      income: amountIn(typed.income),
      incomeFrom: typed.incomeFrom.trim(),
      more: orNull(typed.more),
    },
    signature: signature.trim(),
    consentVersion: APPLICANT_CONSENT_VERSION,
  };
}

/** The home, the rent, and the rules that they read, so that nobody signs under other ones. */
export const seenIn = ({ rules, rent, deposit, ...ad }: PublicAd): AdTerms => ({
  ...rules,
  address: listingAddress(ad),
  rent: rent ?? '',
  deposit,
});

const namesOf = ({ others }: TypedGroup): string[] =>
  others.map(({ name }) => name.trim()).filter((name) => name !== '');

export function groupToSend(typed: TypedGroup): { group: AboutGroup; others: string[] } {
  const others = namesOf(typed);
  return {
    group: {
      moveInOn: orNull(typed.moveInOn),
      people: Number(typed.people) || others.length + 1,
      pets: orNull(typed.pets),
    },
    others,
  };
}

const TOKEN_BYTES = 16;

/** Their link afterwards. */
export const newLink = (): string =>
  btoa(String.fromCharCode(...crypto.getRandomValues(new Uint8Array(TOKEN_BYTES))))
    .replaceAll('+', '-')
    .replaceAll('/', '_')
    .replaceAll('=', '');

const PREFIX = 'application ';

/** Stays in this tab, so that a reload or a call in between loses nothing. It's nobody else's business after that. */
export function keptDraft<Draft extends object>(key: string, start: Draft): Draft {
  try {
    return { ...start, ...(JSON.parse(sessionStorage.getItem(PREFIX + key) ?? '{}') as Partial<Draft>) };
  } catch {
    return start;
  }
}

export const keepDraft = (key: string, draft: object): void =>
  sessionStorage.setItem(PREFIX + key, JSON.stringify(draft));

export const dropDraft = (key: string): void => sessionStorage.removeItem(PREFIX + key);

const nullToEmpty = (text: string | null): string => text ?? '';

const depositOf = ({ deposit }: AdTerms): string => (deposit === null || deposit === '0.00' ? '' : deposit);

/** A new lease that starts with what the people who got a yes wrote. */
export function leaseFor({ applicants, terms, group }: ApplicationDetail): TypedLease {
  return {
    ...emptyLease(),
    tenants: applicants.map(({ name, email, phone }) => ({
      ...newTenant(),
      name,
      email: nullToEmpty(email),
      phone: nullToEmpty(phone),
    })),
    startsOn: nullToEmpty(group.moveInOn),
    rent: terms.rent,
    deposit: depositOf(terms),
  };
}
