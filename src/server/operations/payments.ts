import { z } from 'zod';
import type { CategoryId } from '../../shared/categories.ts';
import { dollars, fromCents, toCents } from '../../shared/money.ts';
import type { ClusterContext } from '../context.ts';
import { AppError, notFound } from '../errors.ts';
import { clusterChange } from '../operation.ts';
import { tieNames } from './expense-names.ts';
import {
  expenseColumns,
  findExpense,
  partsOf,
  paymentLabel,
  paymentPart,
  presentExpense,
  requireProperties,
  wholePayment,
  withCategories,
} from './expenses.ts';
import { amount, id } from './fields.ts';
import { assignments, clusterOf, countOf, insertMany, type Row } from './sql.ts';

export const MOST_PARTS = 20;

export const part = z.strictObject({
  ...paymentPart,
  propertyId: id
    .nullable()
    .optional()
    .describe('Leave out when it is for the same property as the whole payment. Null for a shared cost'),
});

type Part = z.infer<typeof part>;
type PartInCategory = Part & { category: CategoryId };

function requireSum(parts: Part[], totalCents: number): void {
  const sum = parts.reduce((cents, one) => cents + toCents(one.amount), 0);
  if (sum === totalCents) return;
  throw new AppError(
    'invalid_input',
    `The parts add up to ${dollars(fromCents(sum))}, but the payment was ${dollars(fromCents(totalCents))}.`,
  );
}

const PART_COLUMNS: Row = {
  description: null,
  in_service_on: null,
  depreciates_as: null,
};

/** A part always says everything about itself, so nothing is left over from how the payment was split before. */
export const columnsOf = ({ name: _, ...fields }: PartInCategory): Row => ({
  ...PART_COLUMNS,
  ...expenseColumns(fields),
});

export const namesIn = (parts: PartInCategory[], ids: string[]) =>
  parts.flatMap(({ name, category }, i) => {
    const expenseId = ids[i];
    return name && expenseId ? [{ expenseId, name, category }] : [];
  });

interface Whole {
  cents: number;
  propertyId: string | null;
}

export async function checkParts(
  ctx: ClusterContext,
  typed: Part[],
  whole: Whole,
): Promise<PartInCategory[]> {
  requireSum(typed, whole.cents);
  const parts = typed.map((one) => ({
    ...one,
    propertyId: one.propertyId === undefined ? whole.propertyId : one.propertyId,
  }));
  await requireProperties(
    ctx,
    parts.map((one) => one.propertyId),
  );
  return withCategories(ctx, parts);
}

export const paymentOperations = [
  clusterChange({
    name: 'create_payment',
    description:
      'Record one payment that covers several things, such as a mortgage payment or one bill for two houses. A mortgage payment can have interest, principal, property tax, and insurance in it. It stays one payment with one receipt, and each part counts on its own tax line. Principal is recorded but never deducted. The parts have to add up to the amount.',
    input: z.strictObject({
      clusterId: id,
      propertyId: id.nullable().optional().describe('Leave out for a shared cost not assigned to a property'),
      ...wholePayment,
      amount: amount.describe('The whole payment, in dollars as text'),
      parts: z.array(part).min(2).max(MOST_PARTS),
    }),
    role: 'manager',
    findCluster: async (_db, input) => input.clusterId,
    access: 'write',
    async change(
      ctx,
      { propertyId = null, spentOn, vendor, noReceipt = false, amount: total, parts: typed },
    ) {
      const cents = toCents(total);
      const parts = await checkParts(ctx, typed, { cents, propertyId });
      const paymentId = crypto.randomUUID();
      const now = ctx.now.toISOString();
      const ids = parts.map(() => crypto.randomUUID());
      const rows = parts.map((one, i) => ({
        id: ids[i] ?? null,
        cluster_id: ctx.clusterId,
        payment_id: paymentId,
        ...columnsOf(one),
        ...expenseColumns({ spentOn, vendor: vendor ?? null, noReceipt }),
        created_by: ctx.actor.userId,
        created_at: now,
        updated_at: now,
      }));
      return {
        statements: [insertMany(ctx.db, 'expenses', rows), ...tieNames(ctx, namesIn(parts, ids))],
        refused: notFound('cluster'),
        summary: `Add payment ${paymentLabel({ cents, vendor }, parts.length)}`,
        targetId: ids[0] ?? paymentId,
        result: { id: ids[0], paymentId, expenseIds: ids },
      };
    },
  }),

  clusterChange({
    name: 'split_expense',
    description:
      'Split an expense into parts on different tax lines or properties, or change how a payment is split. Its receipts stay with the whole payment. Send every part: these replace the old ones and have to add up to the same total. Send one part to make it a single expense again.',
    input: z.strictObject({
      expenseId: id.describe('The expense, or any part of the payment'),
      amount: amount.optional().describe('Only when the total itself was recorded wrong'),
      parts: z.array(part).min(1).max(MOST_PARTS),
    }),
    role: 'manager',
    findCluster: (db, input) => clusterOf(db, 'expenses', input.expenseId),
    access: 'write',
    async change(ctx, { expenseId, amount: newTotal, parts: typed }) {
      const expense = await findExpense(ctx, expenseId);
      const before = await partsOf(ctx, expense);
      const [kept] = before;
      if (!kept) throw notFound('expense');
      const oldCents = expense.paymentCents ?? expense.amountCents;
      const cents = newTotal === undefined ? oldCents : toCents(newTotal);
      const parts = await checkParts(ctx, typed, { cents, propertyId: kept.propertyId });
      const [first, ...others] = parts;
      if (!first) throw new Error('There is always at least one part');

      const paymentId = others.length > 0 ? crypto.randomUUID() : null;
      const now = ctx.now.toISOString();
      const ids = [kept.id, ...others.map(() => crypto.randomUUID())];
      const own = assignments({
        ...columnsOf(first),
        name_id: null,
        payment_id: paymentId,
        updated_at: now,
      });
      const rows = others.map((one, i) => ({
        id: ids[i + 1] ?? null,
        cluster_id: ctx.clusterId,
        payment_id: paymentId,
        ...columnsOf(one),
        spent_on: kept.spentOn,
        vendor: kept.vendor,
        no_receipt: kept.noReceipt,
        created_by: ctx.actor.userId,
        created_at: now,
        updated_at: now,
      }));
      const isDone = 'EXISTS (SELECT 1 FROM expenses WHERE id = ?1 AND payment_id IS ?2)';
      return {
        statements: [
          ctx.db
            .prepare(
              `UPDATE expenses SET ${own.set}
               WHERE id = ? AND cluster_id = ? AND payment_id IS ? AND ? = (
                 SELECT sum(part.amount_cents) FROM expenses AS part
                 WHERE part.id = expenses.id OR part.payment_id = expenses.payment_id
               )`,
            )
            .bind(...own.values, kept.id, ctx.clusterId, kept.paymentId, oldCents),
          ctx.db
            .prepare(
              `UPDATE files SET expense_id = ?1
               WHERE expense_id IN (SELECT id FROM expenses WHERE payment_id = ?3) AND ${isDone}`,
            )
            .bind(kept.id, paymentId, kept.paymentId),
          ctx.db
            .prepare(`DELETE FROM expenses WHERE payment_id = ?3 AND id <> ?1 AND ${isDone}`)
            .bind(kept.id, paymentId, kept.paymentId),
          ...(rows.length > 0
            ? [
                insertMany(
                  ctx.db,
                  'expenses',
                  rows,
                  "EXISTS (SELECT 1 FROM expenses WHERE payment_id = value ->> '$.payment_id')",
                ),
              ]
            : []),
          ...tieNames(ctx, namesIn(parts, ids)),
        ],
        refused: new AppError('conflict', 'This payment changed while you were looking. Check it again.'),
        summary:
          others.length > 0
            ? `Split ${dollars(fromCents(cents))}${kept.vendor ? `, ${kept.vendor}` : ''} into ${countOf(parts.length, 'part')}`
            : `Join ${paymentLabel({ cents, vendor: kept.vendor }, before.length)}`,
        targetId: kept.id,
        before: { parts: before.map(presentExpense) },
        result: { id: kept.id, paymentId, expenseIds: ids },
      };
    },
  }),
];
