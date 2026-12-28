import { type EveryMonths, nextDue, splitLoanPayment } from '../../shared/bills.ts';
import type { CategoryId } from '../../shared/categories.ts';
import type { NamedExpense } from './expense-names.ts';
import type { Row } from './sql.ts';

export interface BillRow {
  id: string;
  clusterId: string;
  propertyId: string | null;
  title: string;
  vendor: string | null;
  category: CategoryId;
  amountCents: number | null;
  estimateCents: number | null;
  dueOn: string;
  dueDay: number;
  everyMonths: EveryMonths | null;
  paysItself: number;
  /** All three are null unless the bill is a loan payment. Only the escrow can also be null for a loan. */
  loanRate: number | null;
  loanBalanceCents: number | null;
  loanEscrowCents: number | null;
  expenseId: string | null;
  previousId: string | null;
  createdAt: string;
  updatedAt: string;
}

export const SELECT_BILL = `
  SELECT id, cluster_id AS clusterId, property_id AS propertyId, title, vendor, category, amount_cents AS amountCents,
         estimate_cents AS estimateCents, due_on AS dueOn, due_day AS dueDay, every_months AS everyMonths, pays_itself AS paysItself,
         loan_rate AS loanRate, loan_balance_cents AS loanBalanceCents, loan_escrow_cents AS loanEscrowCents,
         expense_id AS expenseId, previous_id AS previousId, created_at AS createdAt, updated_at AS updatedAt
  FROM bills`;

interface Payment {
  cents: number;
  paidOn: string;
  userId: string;
  now: string;
}

interface PaidBill {
  /** The expense that pays the bill. For a loan, the first of its parts. */
  expenseId: string;
  expenses: Row[];
  names: NamedExpense[];
  /** The bill that comes after this one. Null when it's the last. */
  next: Row | null;
}

const PRINCIPAL = 'Loan principal';

interface Part {
  cents: number;
  category: CategoryId;
  name: string | null;
}

function partsOf(bill: BillRow, cents: number): Part[] {
  const { loanRate, loanBalanceCents, loanEscrowCents, category } = bill;
  if (loanRate === null || loanBalanceCents === null) return [{ cents, category, name: null }];
  const loan = { rate: loanRate, balanceCents: loanBalanceCents, escrowCents: loanEscrowCents ?? 0 };
  const { interestCents, principalCents, escrowCents } = splitLoanPayment(cents, loan);
  const parts: Part[] = [
    { cents: interestCents, category, name: bill.title },
    { cents: principalCents, category: 'principal', name: PRINCIPAL },
    { cents: escrowCents, category: 'principal', name: 'Escrow' },
  ];
  return parts.filter((part) => part.cents > 0);
}

/** What goes in the books when a bill is paid, by hand, from a bank line, or by itself. */
export function payBill(bill: BillRow, { cents, paidOn, userId, now }: Payment): PaidBill {
  const parts = partsOf(bill, cents);
  const paymentId = parts.length > 1 ? crypto.randomUUID() : null;
  const expenses = parts.map((part) => ({
    id: crypto.randomUUID(),
    cluster_id: bill.clusterId,
    property_id: bill.propertyId,
    payment_id: paymentId,
    spent_on: paidOn,
    amount_cents: part.cents,
    category: part.category,
    vendor: bill.vendor,
    description: bill.title,
    created_by: userId,
    created_at: now,
    updated_at: now,
  }));
  const [first] = expenses;
  if (!first) throw new Error('A payment always has a part');
  const names = parts.flatMap(({ name, category }, i) => {
    const expenseId = expenses[i]?.id;
    return name && expenseId ? [{ expenseId, name, category }] : [];
  });
  const principalCents = parts.find(({ name }) => name === PRINCIPAL)?.cents ?? 0;
  return { expenseId: first.id, expenses, names, next: nextBill(bill, principalCents, now) };
}

function nextBill(bill: BillRow, principalCents: number, now: string): Row | null {
  const { everyMonths, dueOn, dueDay, loanBalanceCents } = bill;
  const owed = loanBalanceCents === null ? null : loanBalanceCents - principalCents;
  if (everyMonths === null || (owed !== null && owed <= 0)) return null;
  return {
    id: crypto.randomUUID(),
    cluster_id: bill.clusterId,
    property_id: bill.propertyId,
    title: bill.title,
    vendor: bill.vendor,
    category: bill.category,
    amount_cents: bill.amountCents,
    due_on: nextDue(dueOn, everyMonths, dueDay),
    due_day: dueDay,
    every_months: everyMonths,
    pays_itself: bill.paysItself,
    loan_rate: bill.loanRate,
    loan_balance_cents: owed,
    loan_escrow_cents: bill.loanEscrowCents,
    previous_id: bill.id,
    created_at: now,
    updated_at: now,
  };
}

/** For `insertMany`: the bill before it is paid, and nothing follows that one yet. */
export const NEXT_IS_MISSING = `
  EXISTS (SELECT 1 FROM bills b WHERE b.id = value ->> '$.previous_id' AND b.expense_id IS NOT NULL)
  AND NOT EXISTS (SELECT 1 FROM bills b WHERE b.previous_id = value ->> '$.previous_id')`;

/** An owner who already calls something by the bill's title means the same thing. */
export function tieToTitle(db: D1Database, expenseIds: string[]): D1PreparedStatement {
  return db
    .prepare(
      `UPDATE expenses SET name_id =
         (SELECT n.id FROM expense_names n WHERE n.cluster_id = expenses.cluster_id AND n.name = expenses.description)
       WHERE id IN (SELECT value FROM json_each(?)) AND name_id IS NULL`,
    )
    .bind(JSON.stringify(expenseIds));
}
