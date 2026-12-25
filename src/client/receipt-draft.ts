import { homeAt } from '../shared/address.ts';
import { READ_FIELDS, type ReceiptRead } from '../shared/receipt-reading.ts';
import type { Expense } from '../shared/records.ts';
import { type Draft, paidTo } from './draft.ts';

type Homes = { id: string; street: string; city: string; zip: string }[];

interface Known {
  /** Newest first. */
  past: Expense[];
  homes: Homes;
}

type Purpose = Pick<Draft, 'name' | 'category'>;

/** The owner's habit wins. For a store where they buy all kinds of things, what was bought says more. */
function purposeOf(vendor: string, looksLike: Draft['looksLike'], past: Expense[]): Purpose {
  const before = paidTo(vendor, past);
  const lines = new Set(before.map(({ category }) => category));
  const [usual] = lines.size === 1 ? lines : [];
  const category = usual ?? looksLike;
  return { category, name: before.find((expense) => expense.category === category)?.name ?? '' };
}

const homeOn = ({ street, zip }: ReceiptRead, homes: Homes) =>
  street === null ? undefined : homeAt({ street, zip }, homes);

/** Puts what the receipt says into the form. What the owner typed since `start` stays. */
export function fillIn(draft: Draft, start: Draft, read: ReceiptRead, { past, homes }: Known): Draft {
  const keepTyped = <Field extends keyof Draft>(field: Field, found: Draft[Field] | null | undefined) =>
    draft[field] === start[field] && found ? found : draft[field];
  const vendor = keepTyped('vendor', read.vendor && (paidTo(read.vendor, past)[0]?.vendor ?? read.vendor));
  const looksLike = read.category ?? '';
  const hasPurpose = draft.name !== start.name || draft.category !== start.category;
  return {
    ...draft,
    vendor,
    spentOn: keepTyped('spentOn', read.spentOn),
    propertyId: keepTyped('propertyId', homeOn(read, homes)?.id),
    description: keepTyped('description', read.description),
    amount: keepTyped('amount', read.amount),
    looksLike,
    ...(hasPurpose ? {} : purposeOf(vendor, looksLike, past)),
  };
}

/** `check`: hard to read, or not what the receipt looks like. `missing`: the receipt doesn't say. */
export type Doubt = 'check' | 'missing';
export type Doubts = Partial<Record<keyof Draft, Doubt>>;

/** What the owner should look at twice. Whatever they have changed since is settled. */
export function doubtsAbout(draft: Draft, start: Draft, read: ReceiptRead, homes: Homes): Doubts {
  const doubts: Doubts = {};
  for (const field of READ_FIELDS) {
    if (read[field] === null && draft[field] === start[field]) doubts[field] = 'missing';
    else if (read.unsure.includes(field) && draft[field] === read[field]) doubts[field] = 'check';
  }
  const isLeftOver = start.propertyId !== '' && draft.propertyId === start.propertyId;
  if (isLeftOver && read.street !== null && !homeOn(read, homes)) doubts.propertyId = 'check';
  const isPicked = !draft.isCategoryGuessed || !draft.isNameGuessed;
  const looksDifferent = read.category !== null && draft.category !== '' && draft.category !== read.category;
  if (!isPicked && looksDifferent) doubts.category = 'check';
  return doubts;
}
