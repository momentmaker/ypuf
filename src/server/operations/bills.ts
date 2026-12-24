import { z } from 'zod';
import { EVERY_MONTHS, repeatWords } from '../../shared/bills.ts';
import { CATEGORY_IDS, type CategoryId } from '../../shared/categories.ts';
import { dollars, fromCents, toCents } from '../../shared/money.ts';
import type { Bill } from '../../shared/records.ts';
import type { ClusterContext } from '../context.ts';
import { AppError, notFound } from '../errors.ts';
import { clusterChange, clusterRead } from '../operation.ts';
import { type BillRow, NEXT_IS_MISSING, payBill, SELECT_BILL, tieToTitle } from './bill-payment.ts';
import { tieNames } from './expense-names.ts';
import { date, id, line, positivePrice } from './fields.ts';
import { assignments, clusterOf, insertMany, insertValues, type Row, withoutUndefined } from './sql.ts';

const everyMonths = z
  .union(EVERY_MONTHS.map((months) => z.literal(months)))
  .nullable()
  .describe(
    'How often it comes, in months. Paying it puts the next one on the list. Null when it comes once',
  );

const loan = z
  .strictObject({
    rate: z
      .string()
      .regex(/^([0-2]?\d)(\.\d{1,3})?$/, 'Write the rate like 6.625.')
      .describe('The yearly interest rate in percent, such as "6.625"'),
    balance: positivePrice.describe('What is still owed before this payment'),
    escrow: positivePrice
      .nullable()
      .optional()
      .describe('What the lender sets aside out of each payment for property tax and insurance'),
  })
  .nullable()
  .describe(
    'For a loan payment such as a mortgage. Each payment then splits itself into interest and principal',
  );

const requiredFields = {
  title: line(200).describe('What it is for, such as "Property tax" or "Insurance"'),
  category: z.enum(CATEGORY_IDS).describe('The expense category to use once it is paid'),
  dueOn: date,
};
const optionalFields = {
  vendor: line(200).nullable().optional().describe('Who gets paid'),
  amount: positivePrice.nullable().optional().describe('Leave out when the amount is not known yet'),
  estimate: positivePrice
    .nullable()
    .optional()
    .describe('About how much it will be, to show until the amount is known'),
  everyMonths: everyMonths.optional(),
  paysItself: z
    .boolean()
    .optional()
    .describe('True when the bank pays it on the due date. ypuf then records it that day, without asking'),
  loan: loan.optional(),
};

type BillFields = Partial<z.infer<z.ZodObject<typeof requiredFields & typeof optionalFields>>>;

const toRate = (rate: string): number => Math.round(Number(rate) * 1000);

function toColumns({ title, vendor, category, dueOn, amount, estimate, ...rest }: BillFields): Row {
  return withoutUndefined({
    title,
    vendor,
    category,
    due_on: dueOn,
    due_day: dueOn === undefined ? undefined : Number(dueOn.slice(8, 10)),
    amount_cents: typeof amount === 'string' ? toCents(amount) : amount,
    estimate_cents: typeof estimate === 'string' ? toCents(estimate) : estimate,
    every_months: rest.everyMonths,
    pays_itself: rest.paysItself === undefined ? undefined : Number(rest.paysItself),
    ...(rest.loan !== undefined && {
      loan_rate: rest.loan && toRate(rest.loan.rate),
      loan_balance_cents: rest.loan && toCents(rest.loan.balance),
      loan_escrow_cents: rest.loan?.escrow ? toCents(rest.loan.escrow) : null,
    }),
  });
}

const LOAN_LINES: CategoryId[] = ['mortgage_interest', 'other_interest'];

/** What has to be true of a whole bill, however little of it a change sends. */
function refuseNonsense(bill: Pick<Bill, 'amount' | 'category' | 'paysItself' | 'loan'>): void {
  if (bill.paysItself && bill.amount === null) {
    throw new AppError(
      'invalid_input',
      'How much is it? A bill can only pay itself when ypuf knows the amount.',
    );
  }
  if (bill.loan && !LOAN_LINES.includes(bill.category)) {
    throw new AppError('invalid_input', 'A loan payment goes on a tax line for interest.');
  }
}

function present(row: BillRow): Bill {
  const {
    amountCents,
    estimateCents,
    dueDay: _,
    paysItself,
    loanRate,
    loanBalanceCents,
    loanEscrowCents,
    ...bill
  } = row;
  return {
    ...bill,
    amount: amountCents === null ? null : fromCents(amountCents),
    estimate: amountCents === null && estimateCents !== null ? fromCents(estimateCents) : null,
    paysItself: paysItself === 1,
    loan:
      loanRate === null || loanBalanceCents === null
        ? null
        : {
            rate: String(loanRate / 1000),
            balance: fromCents(loanBalanceCents),
            escrow: loanEscrowCents === null ? null : fromCents(loanEscrowCents),
          },
  };
}

function selectBill(ctx: ClusterContext, billId: string): Promise<BillRow | null> {
  return ctx.db
    .prepare(`${SELECT_BILL} WHERE id = ? AND cluster_id = ?`)
    .bind(billId, ctx.clusterId)
    .first<BillRow>();
}

async function findBill(ctx: ClusterContext, billId: string): Promise<BillRow> {
  const row = await selectBill(ctx, billId);
  if (!row) throw notFound('bill');
  return row;
}

export async function billIfAny(ctx: ClusterContext, billId: string): Promise<Bill | null> {
  const row = await selectBill(ctx, billId);
  return row && present(row);
}

const alreadyPaid = () => new AppError('conflict', 'This bill is already paid.');

export const billOperations = [
  clusterRead({
    name: 'list_bills',
    description:
      'List bills by due date. A bill with an expenseId is paid, and that expense records the payment. A bill without a propertyId is for every property.',
    input: z.strictObject({ clusterId: id, propertyId: id.optional() }),
    role: 'viewer',
    findCluster: async (_db, input) => input.clusterId,
    async read(ctx, { propertyId }): Promise<Bill[]> {
      const { results } = await ctx.db
        .prepare(
          `${SELECT_BILL} WHERE cluster_id = ?1 AND (?2 IS NULL OR property_id = ?2) ORDER BY due_on, rowid`,
        )
        .bind(ctx.clusterId, propertyId ?? null)
        .all<BillRow>();
      return results.map(present);
    },
  }),

  clusterChange({
    name: 'create_bill',
    description:
      "Note a bill that has to be paid, so it shows on the owner's home screen as its due date gets close. It can repeat, such as a mortgage, insurance, HOA dues, or lawn care.",
    input: z
      .strictObject({
        propertyId: id.nullable().optional(),
        clusterId: id.optional().describe('For a bill that covers every property. Leave propertyId out then'),
        ...requiredFields,
        ...optionalFields,
      })
      .refine(
        ({ propertyId, clusterId }) => propertyId || clusterId,
        'Say which property it is for, or which cluster when it covers every property.',
      ),
    role: 'manager',
    findCluster: async (db, { propertyId, clusterId }) =>
      propertyId ? clusterOf(db, 'properties', propertyId) : (clusterId ?? null),
    access: 'write',
    async change(ctx, { propertyId = null, clusterId: _, ...fields }) {
      const { amount = null, category, paysItself = false } = fields;
      refuseNonsense({
        amount,
        category,
        paysItself,
        loan: fields.loan ? { ...fields.loan, escrow: fields.loan.escrow ?? null } : null,
      });
      const billId = crypto.randomUUID();
      const createdAt = ctx.now.toISOString();
      const row = insertValues({
        id: billId,
        cluster_id: ctx.clusterId,
        property_id: propertyId,
        ...toColumns(fields),
        created_at: createdAt,
        updated_at: createdAt,
      });
      return {
        statements: [
          ctx.db
            .prepare(`INSERT INTO bills (${row.columns}) VALUES (${row.placeholders})`)
            .bind(...row.values),
        ],
        refused: notFound('property'),
        summary: `Add bill ${fields.title}, due ${fields.dueOn}${fields.everyMonths ? `, ${repeatWords(fields.everyMonths)}` : ''}`,
        targetId: billId,
        result: { id: billId },
      };
    },
  }),

  clusterChange({
    name: 'update_bill',
    description:
      'Change a bill that is not paid yet, and the ones that come after it. Send only the fields to change.',
    input: z.strictObject({ billId: id, ...z.object(requiredFields).partial().shape, ...optionalFields }),
    role: 'manager',
    findCluster: (db, input) => clusterOf(db, 'bills', input.billId),
    access: 'write',
    async change(ctx, { billId, ...fields }) {
      const { set, values } = assignments(toColumns(fields));
      const before = await findBill(ctx, billId);
      const old = present(before);
      refuseNonsense({
        amount: fields.amount === undefined ? old.amount : fields.amount,
        category: fields.category ?? old.category,
        paysItself: fields.paysItself ?? old.paysItself,
        loan:
          fields.loan === undefined
            ? old.loan
            : fields.loan && { ...fields.loan, escrow: fields.loan.escrow ?? null },
      });
      return {
        statements: [
          ctx.db
            .prepare(
              `UPDATE bills SET ${set}, updated_at = ? WHERE id = ? AND cluster_id = ? AND expense_id IS NULL`,
            )
            .bind(...values, ctx.now.toISOString(), billId, ctx.clusterId),
        ],
        refused: alreadyPaid(),
        summary: `Edit bill ${before.title}`,
        targetId: billId,
        before: old,
        result: { id: billId },
      };
    },
  }),

  clusterChange({
    name: 'pay_bill',
    description:
      'Record that a bill was paid, as an expense. A loan payment is split into interest and principal. When the bill repeats, the next one goes on the list. This does not send any money: the owner pays the bill themselves. Deleting the expense opens the bill again.',
    input: z.strictObject({
      billId: id,
      paidOn: date,
      amount: positivePrice.optional().describe('What was really paid, when it differs from the bill'),
    }),
    role: 'manager',
    findCluster: (db, input) => clusterOf(db, 'bills', input.billId),
    access: 'write',
    async change(ctx, { billId, paidOn, amount }) {
      const bill = await findBill(ctx, billId);
      const cents = amount === undefined ? bill.amountCents : toCents(amount);
      if (cents === null)
        throw new AppError('invalid_input', 'How much was it? This bill has no amount yet.');
      const now = ctx.now.toISOString();
      const paid = payBill(bill, { cents, paidOn, userId: ctx.actor.userId, now });
      const isOpen = 'EXISTS (SELECT 1 FROM bills WHERE id = ?2 AND cluster_id = ?3 AND expense_id IS NULL)';
      return {
        statements: [
          insertMany(ctx.db, 'expenses', paid.expenses, isOpen, [billId, ctx.clusterId]),
          ctx.db
            .prepare(
              `UPDATE bills SET expense_id = ?1, updated_at = ?2
               WHERE id = ?3 AND EXISTS (SELECT 1 FROM expenses WHERE id = ?1)`,
            )
            .bind(paid.expenseId, now, billId),
          ...tieNames(ctx, paid.names),
          tieToTitle(ctx.db, [paid.expenseId]),
          ...(paid.next ? [insertMany(ctx.db, 'bills', [paid.next], NEXT_IS_MISSING)] : []),
        ],
        refused: alreadyPaid(),
        summary: `Pay bill ${bill.title}, ${dollars(fromCents(cents))}`,
        targetId: billId,
        before: present(bill),
        result: { expenseId: paid.expenseId, nextBillId: paid.next?.id ?? null },
      };
    },
  }),

  clusterChange({
    name: 'delete_bill',
    description: 'Delete a bill. If it was paid, the expense stays.',
    input: z.strictObject({ billId: id }),
    role: 'manager',
    findCluster: (db, input) => clusterOf(db, 'bills', input.billId),
    access: 'approval',
    async change(ctx, { billId }) {
      const before = await findBill(ctx, billId);
      return {
        statements: [
          ctx.db.prepare('DELETE FROM bills WHERE id = ? AND cluster_id = ?').bind(billId, ctx.clusterId),
        ],
        refused: notFound('bill'),
        summary: `Delete bill ${before.title}`,
        targetId: billId,
        before: present(before),
        result: { deleted: true },
      };
    },
  }),
];
