import { type EveryMonths, isAddedTaxBill, repeatWords, splitLoanPayment } from '../shared/bills.ts';
import type { CategoryId } from '../shared/categories.ts';
import { readAmount, wholeAmount } from '../shared/format.ts';
import { dollars, fromCents, toCents } from '../shared/money.ts';
import type { Bill, BillLoan } from '../shared/records.ts';
import { t } from '../shared/translate.ts';
import { ApiError, op } from './api.ts';
import { toPropertyId } from './draft.ts';

/** What landlords usually pay, with the tax line and how often it comes. */
export const USUAL_BILLS: Record<string, { category: CategoryId; everyMonths: EveryMonths }> = {
  Mortgage: { category: 'mortgage_interest', everyMonths: 1 },
  'Property tax': { category: 'taxes', everyMonths: 12 },
  Insurance: { category: 'insurance', everyMonths: 12 },
  'HOA dues': { category: 'other', everyMonths: 1 },
  'Lawn care': { category: 'cleaning_maintenance', everyMonths: 1 },
  Utilities: { category: 'utilities', everyMonths: 1 },
};

/** A bill as it is being typed. */
export interface TypedBill {
  propertyId: string;
  title: string;
  vendor: string;
  category: CategoryId | '';
  dueOn: string;
  amount: string;
  everyMonths: EveryMonths | null;
  paysItself: boolean;
  rate: string;
  balance: string;
  escrow: string;
}

export function startBill(propertyId: string, bill?: Bill): TypedBill {
  return {
    propertyId,
    title: bill?.title ?? '',
    vendor: bill?.vendor ?? '',
    category: bill?.category ?? '',
    dueOn: bill?.dueOn ?? '',
    amount: bill?.amount ?? '',
    everyMonths: bill?.everyMonths ?? null,
    paysItself: bill?.paysItself ?? false,
    rate: bill?.loan?.rate ?? '',
    balance: bill?.loan?.balance ?? '',
    escrow: bill?.loan?.escrow ?? '',
  };
}

/** Knowing what it is says the tax line and how often it comes, unless that was chosen already. */
export function typeTitle(typed: TypedBill, title: string): TypedBill {
  const usual = USUAL_BILLS[title];
  return usual ? { ...typed, title, ...usual } : { ...typed, title };
}

export const isLoanLine = (category: CategoryId | ''): boolean =>
  category === 'mortgage_interest' || category === 'other_interest';

export function amountOrNull(typed: string): string | null {
  if (typed.trim() === '') return null;
  const amount = readAmount(typed);
  if (amount === null) throw new ApiError('invalid_input', t`Write the amount like 45.10.`);
  return amount;
}

function loanOf({ category, rate, balance, escrow }: TypedBill): BillLoan | null {
  if (!isLoanLine(category)) return null;
  const typed = { rate: rate.replace('%', '').trim(), balance: amountOrNull(balance) };
  if (typed.rate === '' && typed.balance === null) return null;
  if (typed.rate === '' || typed.balance === null) {
    throw new ApiError(
      'invalid_input',
      t`To split the payments, ypuf needs both the rate and what you still owe.`,
    );
  }
  return { rate: typed.rate, balance: typed.balance, escrow: amountOrNull(escrow) };
}

export function toBillFields(typed: TypedBill) {
  const { title, vendor, category, dueOn, amount, everyMonths, paysItself } = typed;
  return {
    title,
    vendor: vendor.trim() || null,
    category,
    dueOn,
    amount: amountOrNull(amount),
    everyMonths,
    paysItself,
    loan: loanOf(typed),
  };
}

/** Opens the form for the amount of one bill, on its property's page. */
export const ENTER_AMOUNT = 'amount';
export const enterAmountPath = (propertyId: string, billId: string): string =>
  `/properties/${propertyId}?${new URLSearchParams({ [ENTER_AMOUNT]: billId })}#bills`;

export const whoseBill = (propertyId: string, clusterId: string) =>
  toPropertyId(propertyId) === null ? { clusterId } : { propertyId };

/** Such as "every month, $241,300 to go". Empty for a bill that comes once. */
export const billWords = ({ everyMonths, loan }: Pick<Bill, 'everyMonths' | 'loan'>): string =>
  [
    ...(everyMonths ? [repeatWords(everyMonths)] : []),
    ...(loan ? [t`${wholeAmount(loan.balance)} to go`] : []),
  ].join(t`, `);

export interface BillGroup {
  /** More than one when several homes have the same bill on the same day. */
  bills: Bill[];
  /** Null while one of them has neither an amount nor a guess. */
  total: string | null;
}

/** One for each row, in the order of the list. */
export function billGroups(bills: Bill[]): BillGroup[] {
  const alike = ({ title, dueOn, everyMonths, paysItself }: Bill) =>
    JSON.stringify([title, dueOn, everyMonths, paysItself]);
  return [...Map.groupBy(bills, alike).values()]
    .flatMap((group) => (areOfDifferentHomes(group) ? [group] : group.map((bill) => [bill])))
    .map((group) => ({ bills: group, total: totalOf(group) }));
}

/** One home can have two that look the same, such as one for each water meter. */
const areOfDifferentHomes = (bills: Bill[]): boolean =>
  new Set(bills.map(({ propertyId }) => propertyId)).size === bills.length;

function totalOf(bills: Bill[]): string | null {
  const amounts = bills.map(({ amount, estimate }) => amount ?? estimate);
  if (amounts.includes(null)) return null;
  const sum = wholeAmount(fromCents(amounts.reduce((cents, amount) => cents + toCents(amount ?? '0'), 0)));
  return bills.some(({ amount }) => amount === null) ? t`About ${sum}` : sum;
}

/** How a loan payment of this size splits. Null for any other bill, and while the amount can't be read. */
export function splitWords({ loan }: Bill, typed: string): string | null {
  const amount = readAmount(typed);
  if (!loan || amount === null) return null;
  const { interestCents, principalCents, escrowCents } = splitLoanPayment(toCents(amount), {
    rate: Math.round(Number(loan.rate) * 1000),
    balanceCents: toCents(loan.balance),
    escrowCents: loan.escrow === null ? 0 : toCents(loan.escrow),
  });
  const parts: [number, string][] = [
    [interestCents, t`interest`],
    [principalCents, t`principal`],
    [escrowCents, t`escrow`],
  ];
  return parts
    .filter(([cents]) => cents > 0)
    .map(([cents, name]) => `${dollars(fromCents(cents))} ${name}`)
    .join(t`, `);
}

/** The next one that somebody has to pay themselves. */
export const nextToPay = (bills: Bill[]): Bill | undefined =>
  bills
    .filter(({ expenseId, paysItself }) => expenseId === null && !paysItself)
    .toSorted((a, b) => a.dueOn.localeCompare(b.dueOn))[0];

/** What the open bills come to in a usual month. Null when none of them repeats. */
export function monthlyTotal(bills: Bill[]): string | null {
  // When somebody takes back a payment, the bill that came after it is on the list, too.
  const open = new Set(bills.map(({ id }) => id));
  const repeating = bills.filter(
    ({ everyMonths, amount, previousId }) =>
      everyMonths !== null && amount !== null && !(previousId !== null && open.has(previousId)),
  );
  if (repeating.length === 0) return null;
  const cents = repeating.reduce(
    (sum, { amount, everyMonths }) => sum + toCents(amount ?? '0') / (everyMonths ?? 1),
    0,
  );
  return fromCents(Math.round(cents / 100) * 100);
}

/** Says that the lender pays, and takes away the bill that ypuf added for it. Bills the owner made stay. */
export async function leaveTaxToLender(clusterId: string, propertyId: string): Promise<void> {
  await op('set_tax_payer', { propertyId, lenderPays: true });
  const bills = await op<Bill[]>('list_bills', { clusterId, propertyId });
  for (const { id } of bills.filter(isAddedTaxBill)) await op('delete_bill', { billId: id });
}
