import { homeAt } from '../shared/address.ts';
import { READ_FIELDS, type ReceiptRead } from '../shared/receipt-reading.ts';
import type { Expense } from '../shared/records.ts';
import { type Draft, paidTo } from './draft.ts';

interface Known {
  /** Newest first. */
  past: Expense[];
  homes: { id: string; street: string; zip: string }[];
}

type Purpose = Pick<Draft, 'name' | 'category'>;

/** The owner's habit wins. For a store where they buy all kinds of things, what was bought says more. */
function purposeOf({ vendor, category: looksLike }: ReceiptRead, past: Expense[]): Purpose {
  const before = vendor === null ? [] : paidTo(vendor, past);
  const lines = new Set(before.map(({ category }) => category));
  const [usual] = lines.size === 1 ? lines : [];
  const category = usual ?? looksLike ?? '';
  return { category, name: before.find((expense) => expense.category === category)?.name ?? '' };
}

/** Puts what the receipt says into the form. What the owner typed since `start` stays. */
export function fillIn(draft: Draft, start: Draft, read: ReceiptRead, { past, homes }: Known): Draft {
  const { vendor, street, zip } = read;
  const found = {
    spentOn: read.spentOn,
    propertyId: street === null ? null : homeAt({ street, zip }, homes)?.id,
    vendor: vendor === null ? null : (paidTo(vendor, past)[0]?.vendor ?? vendor),
    description: read.description,
    amount: read.amount,
  };
  const news = Object.entries(found).filter(
    ([field, value]) => value && draft[field as keyof typeof found] === start[field as keyof typeof found],
  );
  const hasPurpose = draft.name !== start.name || draft.category !== start.category;
  return { ...draft, ...Object.fromEntries(news), ...(hasPurpose ? {} : purposeOf(read, past)) };
}

/** `check`: hard to read, or not what it looks like. `missing`: the receipt doesn't say. */
export type Doubt = 'check' | 'missing';
export type Doubts = Partial<Record<keyof Draft, Doubt>>;

/** What the owner should look at twice. Whatever they have changed since is settled. */
export function doubtsAbout(draft: Draft, start: Draft, read: ReceiptRead): Doubts {
  const doubts: Doubts = {};
  for (const field of READ_FIELDS) {
    if (read[field] === null && draft[field] === start[field]) doubts[field] = 'missing';
    else if (read.unsure.includes(field) && draft[field] === read[field]) doubts[field] = 'check';
  }
  const isPicked = !draft.isCategoryGuessed || !draft.isNameGuessed;
  const looksDifferent = read.category !== null && draft.category !== '' && draft.category !== read.category;
  if (!isPicked && looksDifferent) doubts.category = 'check';
  return doubts;
}
