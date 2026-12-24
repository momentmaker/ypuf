import { z } from 'zod';
import {
  CATEGORIES,
  CATEGORY_IDS,
  type CategoryId,
  DEDUCTIBLE,
  isDeductible,
} from '../../shared/categories.ts';
import { dollars, fromCents, toCents } from '../../shared/money.ts';
import type { Expense, ExpenseList, PropertySummary, YearSummary } from '../../shared/records.ts';
import type { ClusterContext } from '../context.ts';
import { notFound } from '../errors.ts';
import { sweepDeletedFiles } from '../files.ts';
import { clusterChange, clusterRead } from '../operation.ts';
import { amount, date, id, line, paragraph, year } from './fields.ts';
import { propertyLabel } from './properties.ts';
import { alongWith, assignments, clusterOf, insertValues, type Row, withoutUndefined } from './sql.ts';

const category = z
  .enum(CATEGORY_IDS)
  .describe(CATEGORY_IDS.map((name) => `${name}: ${CATEGORIES[name].covers}`).join('. '));

const propertyId = id
  .nullable()
  .optional()
  .describe('Leave out for a shared cost not assigned to a property');

const detailFields = {
  vendor: line(200).nullable().optional(),
  description: paragraph.nullable().optional(),
  noReceipt: z
    .boolean()
    .optional()
    .describe('True when the owner has no receipt for this and never will, so ypuf stops asking for it'),
};

const requiredFields = { spentOn: date, amount, category };

/** Everything a new expense can say about itself, apart from which property it is for. */
export const expenseFields = { ...requiredFields, ...detailFields };

const createInput = z.strictObject({ clusterId: id, propertyId, ...expenseFields });
const updateInput = z.strictObject({
  expenseId: id,
  propertyId,
  ...z.object(requiredFields).partial().shape,
  ...detailFields,
});

type ExpenseFields = Omit<z.infer<typeof updateInput>, 'expenseId'>;

const SELECT_EXPENSE = `
  SELECT id, cluster_id AS clusterId, property_id AS propertyId, spent_on AS spentOn, amount_cents AS amountCents,
         category, vendor, description, no_receipt AS noReceipt, created_at AS createdAt, updated_at AS updatedAt,
         (SELECT count(*) FROM files WHERE files.expense_id = expenses.id) AS fileCount
  FROM expenses`;

type ExpenseRow = Omit<Expense, 'amount' | 'noReceipt'> & { amountCents: number; noReceipt: number };

export function expenseColumns(fields: ExpenseFields): Row {
  return withoutUndefined({
    property_id: fields.propertyId,
    spent_on: fields.spentOn,
    amount_cents: fields.amount === undefined ? undefined : toCents(fields.amount),
    category: fields.category,
    vendor: fields.vendor,
    description: fields.description,
    no_receipt: fields.noReceipt === undefined ? undefined : Number(fields.noReceipt),
  });
}

function present({ amountCents, noReceipt, ...row }: ExpenseRow): Expense {
  return { ...row, amount: fromCents(amountCents), noReceipt: noReceipt === 1 };
}

export function expenseLabel(expense: {
  cents: number;
  category: CategoryId;
  vendor?: string | null;
}): string {
  const parts = [dollars(fromCents(expense.cents)), expense.vendor, CATEGORIES[expense.category].label];
  return parts.filter(Boolean).join(', ');
}

function selectExpense(ctx: ClusterContext, expenseId: string): Promise<ExpenseRow | null> {
  return ctx.db
    .prepare(`${SELECT_EXPENSE} WHERE id = ? AND cluster_id = ?`)
    .bind(expenseId, ctx.clusterId)
    .first<ExpenseRow>();
}

async function findExpense(ctx: ClusterContext, expenseId: string): Promise<ExpenseRow> {
  const row = await selectExpense(ctx, expenseId);
  if (!row) throw notFound('expense');
  return row;
}

export async function expenseIfAny(ctx: ClusterContext, expenseId: string): Promise<Expense | null> {
  const row = await selectExpense(ctx, expenseId);
  return row && present(row);
}

async function requireProperty(ctx: ClusterContext, propertyId: string | null | undefined): Promise<void> {
  if (!propertyId) return;
  if ((await clusterOf(ctx.db, 'properties', propertyId)) !== ctx.clusterId) throw notFound('property');
}

const categoriesIn = (filter: CategoryId | typeof DEDUCTIBLE): CategoryId[] =>
  filter === DEDUCTIBLE ? CATEGORY_IDS.filter(isDeductible) : [filter];

interface SummaryRow {
  propertyId: string | null;
  street: string | null;
  city: string | null;
  category: CategoryId;
  cents: number;
}

function summarizeProperty(rows: SummaryRow[]): PropertySummary {
  const [first] = rows;
  const byCategory = CATEGORY_IDS.flatMap((name) => rows.filter((row) => row.category === name));
  const deductible = byCategory.filter((row) => isDeductible(row.category));
  const improvements = byCategory.filter((row) => !isDeductible(row.category));
  const total = (some: SummaryRow[]) => fromCents(some.reduce((sum, row) => sum + row.cents, 0));
  return {
    propertyId: first?.propertyId ?? null,
    property:
      first?.street && first.city
        ? propertyLabel({ street: first.street, city: first.city })
        : 'Not assigned',
    lines: byCategory.map((row) => ({
      category: row.category,
      label: CATEGORIES[row.category].label,
      scheduleELine: CATEGORIES[row.category].scheduleELine,
      total: fromCents(row.cents),
    })),
    deductibleTotal: total(deductible),
    improvementTotal: total(improvements),
  };
}

export const expenseOperations = [
  clusterRead({
    name: 'list_expenses',
    description:
      'List expenses, newest first. The count and total cover everything that matches, even when only part is returned.',
    input: z.strictObject({
      clusterId: id,
      propertyId: id.nullable().optional().describe('Null for shared costs not assigned to a property'),
      year: year.optional(),
      category: z
        .union([category, z.literal(DEDUCTIBLE)])
        .optional()
        .describe('One category, or "deductible" for everything except improvements'),
      limit: z.number().int().min(1).max(500).default(100),
      offset: z.number().int().min(0).default(0),
    }),
    role: 'viewer',
    findCluster: async (_db, input) => input.clusterId,
    async read(ctx, input): Promise<ExpenseList> {
      const atProperty = input.propertyId === null ? 'property_id IS ?2' : '(?2 IS NULL OR property_id = ?2)';
      const matches = `cluster_id = ?1 AND ${atProperty}
        AND (?3 IS NULL OR substr(spent_on, 1, 4) = ?3)
        AND (?4 IS NULL OR category IN (SELECT value FROM json_each(?4)))`;
      const values = [
        ctx.clusterId,
        input.propertyId ?? null,
        input.year === undefined ? null : String(input.year),
        input.category === undefined ? null : JSON.stringify(categoriesIn(input.category)),
      ];
      const [totals, page] = await Promise.all([
        ctx.db
          .prepare(
            `SELECT count(*) AS count, COALESCE(sum(amount_cents), 0) AS cents FROM expenses WHERE ${matches}`,
          )
          .bind(...values)
          .first<{ count: number; cents: number }>(),
        ctx.db
          .prepare(`${SELECT_EXPENSE} WHERE ${matches} ORDER BY spent_on DESC, rowid DESC LIMIT ?5 OFFSET ?6`)
          .bind(...values, input.limit, input.offset)
          .all<ExpenseRow>(),
      ]);
      return {
        expenses: page.results.map(present),
        count: totals?.count ?? 0,
        total: fromCents(totals?.cents ?? 0),
      };
    },
  }),

  clusterChange({
    name: 'create_expense',
    description: 'Record money spent on a rental. Improvements are kept apart because they are depreciated.',
    input: createInput,
    role: 'manager',
    findCluster: async (_db, input) => input.clusterId,
    access: 'write',
    async change(ctx, { clusterId, ...fields }) {
      await requireProperty(ctx, fields.propertyId);
      const expenseId = crypto.randomUUID();
      const createdAt = ctx.now.toISOString();
      const row = insertValues({
        id: expenseId,
        cluster_id: clusterId,
        ...expenseColumns(fields),
        created_by: ctx.actor.userId,
        created_at: createdAt,
        updated_at: createdAt,
      });
      return {
        statements: [
          ctx.db
            .prepare(`INSERT INTO expenses (${row.columns}) VALUES (${row.placeholders})`)
            .bind(...row.values),
        ],
        refused: notFound('cluster'),
        summary: `Add expense ${expenseLabel({ ...fields, cents: toCents(fields.amount) })}`,
        targetId: expenseId,
        result: { id: expenseId },
      };
    },
  }),

  clusterChange({
    name: 'update_expense',
    description: 'Change an expense. Send only the fields to change. Null clears an optional field.',
    input: updateInput,
    role: 'manager',
    findCluster: (db, input) => clusterOf(db, 'expenses', input.expenseId),
    access: 'write',
    async change(ctx, { expenseId, ...fields }) {
      const { set, values } = assignments(expenseColumns(fields));
      await requireProperty(ctx, fields.propertyId);
      const before = await findExpense(ctx, expenseId);
      return {
        statements: [
          ctx.db
            .prepare(`UPDATE expenses SET ${set}, updated_at = ? WHERE id = ? AND cluster_id = ?`)
            .bind(...values, ctx.now.toISOString(), expenseId, ctx.clusterId),
        ],
        refused: notFound('expense'),
        summary: `Edit expense ${expenseLabel({ ...before, cents: before.amountCents })}`,
        targetId: expenseId,
        before: present(before),
        result: { id: expenseId },
      };
    },
  }),

  clusterChange({
    name: 'delete_expense',
    description: 'Permanently delete an expense and its receipts.',
    input: z.strictObject({ expenseId: id }),
    role: 'manager',
    findCluster: (db, input) => clusterOf(db, 'expenses', input.expenseId),
    access: 'approval',
    async change(ctx, { expenseId }) {
      const before = await findExpense(ctx, expenseId);
      return {
        statements: [
          ctx.db
            .prepare('DELETE FROM expenses WHERE id = ? AND cluster_id = ?')
            .bind(expenseId, ctx.clusterId),
        ],
        refused: notFound('expense'),
        summary: `Delete expense ${expenseLabel({ ...before, cents: before.amountCents })}${alongWith([before.fileCount, 'file'])}`,
        targetId: expenseId,
        before: present(before),
        afterwards: () => sweepDeletedFiles(ctx.db, ctx.files),
        result: { deleted: true },
      };
    },
  }),

  clusterRead({
    name: 'summarize_expenses',
    description:
      "Add up a year of expenses for each property by IRS Schedule E line. Line numbers are from the 2026 form. Improvements are totaled apart because they are depreciated, not deducted at once. This is a summary for the owner's tax preparer, not tax advice.",
    input: z.strictObject({ clusterId: id, year }),
    role: 'viewer',
    findCluster: async (_db, input) => input.clusterId,
    async read(ctx, input): Promise<YearSummary> {
      const { results } = await ctx.db
        .prepare(
          `SELECT e.property_id AS propertyId, p.street, p.city, e.category, sum(e.amount_cents) AS cents
           FROM expenses e LEFT JOIN properties p ON p.id = e.property_id
           WHERE e.cluster_id = ? AND substr(e.spent_on, 1, 4) = ?
           GROUP BY e.property_id, e.category
           ORDER BY p.created_at IS NULL, p.created_at, p.rowid`,
        )
        .bind(ctx.clusterId, String(input.year))
        .all<SummaryRow>();
      const byProperty = Map.groupBy(results, (row) => row.propertyId);
      return { year: input.year, properties: [...byProperty.values()].map(summarizeProperty) };
    },
  }),
];
