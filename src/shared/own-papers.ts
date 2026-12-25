import { longDate } from './dates.ts';
import type { Answers, Paper, PaperFacts } from './papers/paper.ts';
import type { SignerRole } from './signing.ts';
import { t, writeIn } from './translate.ts';

/** Pages show in whole parts of this many, so that a box is in the same place at every size. */
export const PAGE_PARTS = 10_000;
export const MOST_BOXES = 300;
export const MOST_PAGES = 80;
export const MOST_OWN_PAPERS = 30;
/** Signing reads and writes the whole file at once. */
export const MOST_OWN_BYTES = 10 * 1024 * 1024;

/** What ypuf can fill in by itself. The words are what a box says before anyone filled it in. */
export const FACTS = {
  tenants: t`All tenants`,
  tenant1: t`Tenant 1`,
  tenant2: t`Tenant 2`,
  tenant3: t`Tenant 3`,
  tenant4: t`Tenant 4`,
  tenantPhones: t`Tenants’ phone numbers`,
  tenantEmails: t`Tenants’ email addresses`,
  landlords: t`Landlord`,
  landlordEmail: t`Landlord’s email address`,
  address: t`Address of the rental`,
  street: t`Street and unit`,
  city: t`City`,
  zip: t`ZIP code`,
  rent: t`Rent a month`,
  deposit: t`Deposit`,
  dueDay: t`Day the rent is due`,
  startsOn: t`First day`,
  endsOn: t`Last day`,
  today: t`Today`,
} as const;

export type FactId = keyof typeof FACTS;
export const FACT_IDS = Object.keys(FACTS) as FactId[];

/** Whose line it is. Someone who comes after these signs on a page at the end. */
export const SIGNER_PLACES = ['tenant1', 'tenant2', 'tenant3', 'tenant4', 'landlord1', 'landlord2'] as const;
export type SignerPlace = (typeof SIGNER_PLACES)[number];

/** Where something is on a page, from its top left corner, in PAGE_PARTS of what shows. The first page is 0. */
export interface Place {
  page: number;
  x: number;
  y: number;
  w: number;
  h: number;
}

export type MarkKind = 'signature' | 'initials' | 'signed_on';

export type Goes =
  /** Something ypuf knows, or that the owner types each time. */
  | { kind: 'text'; fact: FactId | null; label: string }
  | { kind: 'tick'; label: string }
  /** What someone puts there by signing. */
  | { kind: MarkKind; who: SignerPlace };

export interface Box extends Place {
  id: string;
  goes: Goes;
}

export interface OwnPaper {
  id: string;
  clusterId: string;
  name: string;
  /** Null while the PDF is still to come from a backup. */
  fileId: string | null;
  boxCount: number;
  updatedAt: string;
}

export interface OwnPaperDetail extends Omit<OwnPaper, 'boxCount'> {
  boxes: Box[];
  facts: PaperFacts;
}

export interface People {
  tenants: string[];
  landlords: string[];
}

/** Everyone is asked for, even when their name isn't on the paper, because they sign it. */
export const PEOPLE_QUESTIONS = ['tenants', 'landlords'] as const;

const linesOf = (text: string): string[] =>
  text
    .split('\n')
    .map((name) => name.trim())
    .filter(Boolean);

export const peopleOn = (facts: PaperFacts, typed: Answers): People => ({
  tenants: linesOf(typed.tenants ?? facts.tenants.map(({ name }) => name).join('\n')),
  landlords: linesOf(typed.landlords ?? facts.landlords.join('\n')),
});

const withoutNothing = (values: (string | null | undefined)[]): string => values.filter(Boolean).join(', ');

/** Such as "118 Cedar Bend, Unit B", "Georgetown", and "78626". */
function partsOf(address: string): { street: string; city: string; zip: string } {
  const [, street = '', city = '', zip = ''] = /^(.+), ([^,]+), [A-Z]{2} (\S+)$/.exec(address) ?? [];
  return { street, city, zip };
}

const isNone = (amount: string): boolean => Number(amount) === 0;
const inWords = (amount: string): string =>
  Number(amount).toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 });

/** Papers are in English, whatever language the page is in. */
export const inEnglish = (day: string): string => writeIn(null, () => longDate(day));

/** Always in English, like every paper. Amounts have no dollar sign, because most forms print it before the line. */
export function knownFacts(facts: PaperFacts, { tenants, landlords }: People): Record<FactId, string> {
  const { lease, address, landlordEmail, today } = facts;
  const [tenant1 = '', tenant2 = '', tenant3 = '', tenant4 = ''] = tenants;
  return {
    tenants: tenants.join(', '),
    tenant1,
    tenant2,
    tenant3,
    tenant4,
    tenantPhones: withoutNothing(facts.tenants.map(({ phone }) => phone)),
    tenantEmails: withoutNothing(facts.tenants.map(({ email }) => email)),
    landlords: landlords.join(', '),
    landlordEmail,
    address,
    ...partsOf(address),
    rent: lease ? inWords(lease.rent) : '',
    deposit: lease && !isNone(lease.deposit) ? inWords(lease.deposit) : '',
    dueDay: lease ? String(lease.dueDay) : '',
    startsOn: lease ? inEnglish(lease.startsOn) : '',
    endsOn: lease?.endsOn ? inEnglish(lease.endsOn) : '',
    today: inEnglish(today),
  };
}

/** What the owner gets asked for a box. Boxes that ask for the same thing share an answer. */
export function questionOf({ id, goes }: Box): string | null {
  if (goes.kind === 'tick') return `tick:${id}`;
  if (goes.kind !== 'text') return null;
  if (goes.fact !== null) return goes.fact;
  const label = goes.label.trim().toLowerCase();
  return label === '' ? `box:${id}` : `ask:${label}`;
}

export interface OwnQuestion {
  id: string;
  label: string;
  isTick: boolean;
  /** What ypuf knows. */
  usual: string;
}

/** The names that ypuf puts in from the list of people have no question of their own. */
const FROM_PEOPLE: FactId[] = ['tenants', 'tenant1', 'tenant2', 'tenant3', 'tenant4', 'landlords'];

export function ownQuestions(boxes: readonly Box[], known: Record<FactId, string>): OwnQuestion[] {
  const seen = new Set<string>();
  return boxes.flatMap((box): OwnQuestion[] => {
    const { goes } = box;
    const id = questionOf(box);
    if (id === null || seen.has(id)) return [];
    seen.add(id);
    if (goes.kind === 'tick') return [{ id, label: goes.label || t`A box to tick`, isTick: true, usual: '' }];
    if (goes.kind !== 'text') return [];
    if (goes.fact !== null && FROM_PEOPLE.includes(goes.fact)) return [];
    const label = goes.fact === null ? goes.label || t`Something to type` : FACTS[goes.fact];
    return [{ id, label, isTick: false, usual: goes.fact === null ? '' : known[goes.fact] }];
  });
}

export const TICKED = 'yes';

export interface FilledBox extends Place {
  text: string;
  isTick: boolean;
}

/** What goes on the paper before anyone signs. Empty boxes are left out. */
export function filledBoxes(
  boxes: readonly Box[],
  known: Record<FactId, string>,
  typed: Answers,
): FilledBox[] {
  return boxes.flatMap(({ goes, ...box }): FilledBox[] => {
    const question = questionOf({ ...box, goes });
    if (question === null) return [];
    const { page, x, y, w, h } = box;
    const isPerson = goes.kind === 'text' && goes.fact !== null && FROM_PEOPLE.includes(goes.fact);
    const usual = goes.kind === 'text' && goes.fact !== null ? known[goes.fact] : '';
    const text = (isPerson ? usual : (typed[question] ?? usual)).trim();
    if (goes.kind === 'tick') return text === TICKED ? [{ page, x, y, w, h, text: 'X', isTick: true }] : [];
    return text === '' ? [] : [{ page, x, y, w, h, text, isTick: false }];
  });
}

/** How many places for text stay empty, for the owner to know before it goes out. */
export const emptyBoxes = (boxes: readonly Box[], known: Record<FactId, string>, typed: Answers): number =>
  boxes.filter(({ goes }) => goes.kind === 'text').length -
  filledBoxes(boxes, known, typed).filter(({ isTick }) => !isTick).length;

export interface Mark extends Place {
  kind: MarkKind;
  name: string;
  role: SignerRole;
}

const personAt = (
  { tenants, landlords }: People,
  who: SignerPlace,
): { name: string; role: SignerRole } | null => {
  const isTenant = who.startsWith('tenant');
  const name = (isTenant ? tenants : landlords)[Number(who.at(-1)) - 1];
  return name === undefined ? null : { name, role: isTenant ? 'Tenant' : 'Landlord' };
};

/** Who puts what where by signing. A box for a second tenant stays empty when there is only one. */
export const marksFor = (boxes: readonly Box[], people: People): Mark[] =>
  boxes.flatMap(({ goes, page, x, y, w, h }) => {
    if (goes.kind === 'text' || goes.kind === 'tick') return [];
    const person = personAt(people, goes.who);
    return person ? [{ page, x, y, w, h, kind: goes.kind, ...person }] : [];
  });

/** The page at the end, for everyone without a box to sign in. It has no blocks when nobody needs it. */
export function signaturePage(name: string, people: People, marks: readonly Mark[]): Paper {
  const everyone = [
    ...people.tenants.map((tenant) => ({ name: tenant, role: 'Tenant' })),
    ...people.landlords.map((landlord) => ({ name: landlord, role: 'Landlord' })),
  ];
  const without = everyone.filter(
    (person) =>
      !marks.some(
        (mark) => mark.kind === 'signature' && mark.name === person.name && mark.role === person.role,
      ),
  );
  if (without.length === 0) return { title: name, blocks: [] };
  return {
    title: name,
    blocks: [
      { kind: 'text', text: `This page belongs to “${name}”. Whoever signs here agrees to all of it.` },
      { kind: 'signatures', people: without },
    ],
  };
}

/** Such as "DR" for Dana Ruiz. */
export const initialsOf = (name: string): string =>
  name
    .split(/[\s-]+/)
    .map((word) => [...word][0]?.toUpperCase() ?? '')
    .join('');
