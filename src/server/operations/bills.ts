import { z } from 'zod';
import { CATEGORY_IDS, type CategoryId } from '../../shared/categories.ts';
import { dollars, fromCents, toCents } from '../../shared/money.ts';
import type { Bill } from '../../shared/records.ts';
import type { ClusterContext } from '../context.ts';
import { AppError, notFound } from '../errors.ts';
import { clusterChange, clusterRead } from '../operation.ts';
import { date, id, line, positivePrice } from './fields.ts';
import { assignments, clusterOf, insertValues, type Row, withoutUndefined } from './sql.ts';

const requiredFields = {
  title: line(200).describe('What it is for, such as "Property tax" or "Insurance"'),
  category: z.enum(CATEGORY_IDS).describe('The expense category to use once it is paid'),
  dueOn: date,
};
const optionalFields = {
  amount: positivePrice.nullable().optional().describe('Leave out when the amount is not known yet'),
};

type BillFields = {
  title?: string | undefined;
  category?: CategoryId | undefined;
  dueOn?: string | undefined;
  amount?: string | null | undefined;
};

type BillRow = Omit<Bill, 'amount'> & { amountCents: number | null };

const SELECT_BILL = `
  SELECT id, cluster_id AS clusterId, property_id AS propertyId, title, category, amount_cents AS amountCents,
         due_on AS dueOn, expense_id AS expenseId, created_at AS createdAt, updated_at AS updatedAt
  FROM bills`;

function toColumns({ title, category, dueOn, amount }: BillFields): Row {
  return withoutUndefined({
    title,
    category,
    due_on: dueOn,
    amount_cents: typeof amount === 'string' ? toCents(amount) : amount,
  });
}

function present({ amountCents, ...row }: BillRow): Bill {
  return { ...row, amount: amountCents === null ? null : fromCents(amountCents) };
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
      'List bills by due date. A bill with an expenseId is paid, and that expense records the payment.',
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
      "Note a bill that has to be paid, so it shows on the owner's home screen as its due date gets close.",
    input: z.strictObject({ propertyId: id, ...requiredFields, ...optionalFields }),
    role: 'manager',
    findCluster: (db, input) => clusterOf(db, 'properties', input.propertyId),
    access: 'write',
    async change(ctx, { propertyId, ...fields }) {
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
        summary: `Add bill ${fields.title}, due ${fields.dueOn}`,
        targetId: billId,
        result: { id: billId },
      };
    },
  }),

  clusterChange({
    name: 'update_bill',
    description: 'Change a bill that is not paid yet. Send only the fields to change.',
    input: z.strictObject({ billId: id, ...z.object(requiredFields).partial().shape, ...optionalFields }),
    role: 'manager',
    findCluster: (db, input) => clusterOf(db, 'bills', input.billId),
    access: 'write',
    async change(ctx, { billId, ...fields }) {
      const { set, values } = assignments(toColumns(fields));
      const before = await findBill(ctx, billId);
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
        before: present(before),
        result: { id: billId },
      };
    },
  }),

  clusterChange({
    name: 'pay_bill',
    description:
      'Record that a bill was paid, as an expense. This does not send any money: the owner pays the bill themselves. Deleting the expense opens the bill again.',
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
      const expenseId = crypto.randomUUID();
      const now = ctx.now.toISOString();
      return {
        statements: [
          ctx.db
            .prepare(
              `INSERT INTO expenses
                 (id, cluster_id, property_id, spent_on, amount_cents, category, name_id, description, created_by, created_at, updated_at)
               SELECT ?1, cluster_id, property_id, ?2, ?3, category,
                      (SELECT id FROM expense_names n WHERE n.cluster_id = bills.cluster_id AND n.name = bills.title),
                      title, ?4, ?5, ?5
               FROM bills WHERE id = ?6 AND cluster_id = ?7 AND expense_id IS NULL`,
            )
            .bind(expenseId, paidOn, cents, ctx.actor.userId, now, billId, ctx.clusterId),
          ctx.db
            .prepare(
              `UPDATE bills SET expense_id = ?1, updated_at = ?2
               WHERE id = ?3 AND EXISTS (SELECT 1 FROM expenses WHERE id = ?1)`,
            )
            .bind(expenseId, now, billId),
        ],
        refused: alreadyPaid(),
        summary: `Pay bill ${bill.title}, ${dollars(fromCents(cents))}`,
        targetId: billId,
        before: present(bill),
        result: { expenseId },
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
