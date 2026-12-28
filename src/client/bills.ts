import { type EveryMonths, isAddedTaxBill, repeatWords, splitLoanPayment } from '../shared/bills.ts';
import type { CategoryId } from '../shared/categories.ts';
import { deadline, longDay, readAmount, wholeAmount } from '../shared/format.ts';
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

/** Such as "pays itself January 5, every month, $241,300 to go". */
export function billWords({ dueOn, everyMonths, paysItself, loan }: Bill, today: string): string {
  const day = paysItself ? t`pays itself ${longDay(dueOn, today)}` : deadline(dueOn, today);
  return [
    day,
    ...(everyMonths ? [repeatWords(everyMonths)] : []),
    ...(loan ? [t`${wholeAmount(loan.balance)} to go`] : []),
  ].join(t`, `);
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

/** What the open bills come to in a usual month. Null when none of them repeats. */
export function monthlyTotal(bills: Bill[]): string | null {
  const sameThings = ['title', 'propertyId', 'vendor', 'amount', 'everyMonths'] as const;
  const isSame = (one: Bill, other: Bill) => sameThings.every((what) => one[what] === other[what]);
  // The next one is on the list already when somebody took back a payment.
  const repeating = bills
    .filter((bill) => bill.everyMonths !== null && bill.amount !== null)
    .filter((bill, i, all) => all.findIndex((other) => isSame(bill, other)) === i);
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
