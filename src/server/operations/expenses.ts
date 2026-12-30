import { z } from 'zod';
import {
  CATEGORIES,
  CATEGORY_IDS,
  type CategoryFilter,
  type CategoryId,
  DEDUCTIBLE,
  isDeductible,
  LOAN_CATEGORIES,
  LOANS,
} from '../../shared/categories.ts';
import { ASSET_KINDS } from '../../shared/depreciation.ts';
import { dollars, fromCents, toCents } from '../../shared/money.ts';
import type { Expense, ExpenseList, NameTotal, PropertySummary, YearSummary } from '../../shared/records.ts';
import type { ClusterContext } from '../context.ts';
import { AppError, notFound } from '../errors.ts';
import { sweepDeletedFiles } from '../files.ts';
import { clusterChange, clusterRead } from '../operation.ts';
import { paidFromEscrow } from './escrow.ts';
import { tieNames, usualCategories } from './expense-names.ts';
import { amount, category, date, expenseName, id, line, paragraph, year } from './fields.ts';
import { propertyLabel } from './properties.ts';
import {
  alongWith,
  assignments,
  clusterOf,
  countOf,
  insertValues,
  type Row,
  withoutUndefined,
} from './sql.ts';

const propertyId = id
  .nullable()
  .optional()
  .describe('Leave out for a shared cost not assigned to a property');

const name = expenseName
  .nullable()
  .optional()
  .describe(
    'The owner’s own word for this kind of cost, such as "Pool guy". A new one is remembered with its tax line. See list_expense_names',
  );

/** What an improvement needs for its depreciation. */
export const improvementFields = {
  inServiceOn: date
    .nullable()
    .optional()
    .describe('For an improvement: the day it was ready to use, when that is not the day it was paid for'),
  depreciatesAs: z
    .enum(ASSET_KINDS)
    .nullable()
    .optional()
    .describe(
      'For an improvement: "building" for part of the building, "five_year" for appliances, carpet, and furniture, "fifteen_year" for fences, driveways, and shrubs',
    ),
};

const paymentFields = {
  vendor: line(200).nullable().optional(),
  noReceipt: z
    .boolean()
    .optional()
    .describe('True when the owner has no receipt for this and never will, so ypuf stops asking for it'),
};

const detailFields = {
  name,
  description: paragraph.nullable().optional(),
  ...improvementFields,
  ...paymentFields,
};

const requiredFields = { spentOn: date, amount, category };

/** Everything a new expense can say about itself, apart from which property it is for. */
export const expenseFields = { ...requiredFields, ...detailFields };

/** When it was paid, to whom, and whether there is a receipt. The parts of one payment have these in common. */
export const wholePayment = { spentOn: date, ...paymentFields };

const usualCategory = category
  .optional()
  .describe(`Leave out when the name already has a tax line. ${category.description}`);

/** One part of a payment, with what can differ between parts. */
export const paymentPart = {
  amount,
  category: usualCategory,
  name,
  description: paragraph.nullable().optional(),
  ...improvementFields,
};

const createInput = z.strictObject({
  clusterId: id,
  propertyId,
  ...expenseFields,
  category: usualCategory,
});
const updateInput = z.strictObject({
  expenseId: id,
  propertyId,
  ...z.object(requiredFields).partial().shape,
  ...detailFields,
});

type ExpenseFields = Omit<z.infer<typeof updateInput>, 'expenseId'>;

/** Finds the files on an expense, or on any part of the payment it belongs to. */
export const filesOf = (expense: string): string =>
  `(files.expense_id = ${expense}.id OR files.expense_id IN
     (SELECT part.id FROM expenses AS part WHERE part.payment_id = ${expense}.payment_id))`;

const PAYMENT_CENTS =
  '(SELECT sum(part.amount_cents) FROM expenses AS part WHERE part.payment_id = e.payment_id)';

const SELECT_EXPENSE = `
  SELECT e.id, e.cluster_id AS clusterId, e.property_id AS propertyId, e.spent_on AS spentOn,
         e.amount_cents AS amountCents, e.category, e.name_id AS nameId,
         (SELECT name FROM expense_names WHERE id = e.name_id) AS name, e.vendor, e.description,
         e.no_receipt AS noReceipt, e.payment_id AS paymentId, ${PAYMENT_CENTS} AS paymentCents,
         e.in_service_on AS inServiceOn, e.depreciates_as AS depreciatesAs,
         e.created_at AS createdAt, e.updated_at AS updatedAt,
         (SELECT count(*) FROM files WHERE ${filesOf('e')}) AS fileCount
  FROM expenses e`;

/** Newest first, with the parts of a payment together and in their own order. */
const NEWEST_FIRST = `ORDER BY e.spent_on DESC,
  COALESCE((SELECT min(part.rowid) FROM expenses AS part WHERE part.payment_id = e.payment_id), e.rowid) DESC,
  e.rowid`;

export type ExpenseRow = Omit<Expense, 'amount' | 'noReceipt' | 'paymentTotal'> & {
  amountCents: number;
  noReceipt: number;
  paymentCents: number | null;
};

export function expenseColumns(fields: ExpenseFields): Row {
  return withoutUndefined({
    property_id: fields.propertyId,
    spent_on: fields.spentOn,
    amount_cents: fields.amount === undefined ? undefined : toCents(fields.amount),
    category: fields.category,
    vendor: fields.vendor,
    description: fields.description,
    in_service_on: fields.inServiceOn,
    depreciates_as: fields.depreciatesAs,
    no_receipt: fields.noReceipt === undefined ? undefined : Number(fields.noReceipt),
  });
}

export function presentExpense({ amountCents, noReceipt, paymentCents, ...row }: ExpenseRow): Expense {
  return {
    ...row,
    amount: fromCents(amountCents),
    noReceipt: noReceipt === 1,
    paymentTotal: paymentCents === null ? null : fromCents(paymentCents),
  };
}

export function expenseLabel(expense: {
  cents: number;
  category: CategoryId;
  vendor?: string | null;
}): string {
  const parts = [dollars(fromCents(expense.cents)), expense.vendor, CATEGORIES[expense.category].label];
  return parts.filter(Boolean).join(', ');
}

export function paymentLabel(payment: { cents: number; vendor?: string | null }, parts: number): string {
  const words = [dollars(fromCents(payment.cents)), payment.vendor, countOf(parts, 'part')];
  return words.filter(Boolean).join(', ');
}

function selectExpense(ctx: ClusterContext, expenseId: string): Promise<ExpenseRow | null> {
  return ctx.db
    .prepare(`${SELECT_EXPENSE} WHERE e.id = ? AND e.cluster_id = ?`)
    .bind(expenseId, ctx.clusterId)
    .first<ExpenseRow>();
}

export async function findExpense(ctx: ClusterContext, expenseId: string): Promise<ExpenseRow> {
  const row = await selectExpense(ctx, expenseId);
  if (!row) throw notFound('expense');
  return row;
}

/** Every part of a payment, in order. An expense that isn't split is a payment of one part. */
export async function partsOf(ctx: ClusterContext, expense: ExpenseRow): Promise<ExpenseRow[]> {
  if (expense.paymentId === null) return [expense];
  const { results } = await ctx.db
    .prepare(`${SELECT_EXPENSE} WHERE e.payment_id = ? AND e.cluster_id = ? ORDER BY e.rowid`)
    .bind(expense.paymentId, ctx.clusterId)
    .all<ExpenseRow>();
  return results;
}

export async function expenseIfAny(ctx: ClusterContext, expenseId: string): Promise<Expense | null> {
  const row = await selectExpense(ctx, expenseId);
  return row && presentExpense(row);
}

export async function requireProperties(
  ctx: ClusterContext,
  propertyIds: (string | null | undefined)[],
): Promise<void> {
  for (const one of new Set(propertyIds)) {
    if (one && (await clusterOf(ctx.db, 'properties', one)) !== ctx.clusterId) throw notFound('property');
  }
}

/** Fills in the tax line that a name already has. */
export async function withCategories<Fields extends { category?: CategoryId; name?: string | null }>(
  ctx: ClusterContext,
  all: Fields[],
): Promise<(Fields & { category: CategoryId })[]> {
  const usual = all.every((fields) => fields.category) ? new Map() : await usualCategories(ctx);
  return all.map((fields) => {
    const known = fields.category ?? usual.get(fields.name?.toLowerCase());
    if (known) return { ...fields, category: known };
    throw new AppError(
      'invalid_input',
      fields.name
        ? `“${fields.name}” is a new name. Give its category too, and ypuf remembers it.`
        : 'Give a category, or a name that already has one.',
    );
  });
}

function categoriesIn(filter: CategoryFilter): readonly CategoryId[] {
  if (filter === LOANS) return LOAN_CATEGORIES;
  return filter === DEDUCTIBLE ? CATEGORY_IDS.filter(isDeductible) : [filter];
}

export interface SummaryRow {
  propertyId: string | null;
  street: string | null;
  city: string | null;
  category: CategoryId;
  nameId: string | null;
  name: string | null;
  cents: number;
}

const sumOf = (rows: SummaryRow[]) => rows.reduce((sum, row) => sum + row.cents, 0);

function byName(rows: SummaryRow[]): NameTotal[] {
  const groups = Map.groupBy(rows, (row) => row.nameId ?? row.category);
  return [...groups.values()]
    .toSorted((a, b) => sumOf(b) - sumOf(a))
    .flatMap((group) => {
      const [first] = group;
      if (!first) return [];
      return {
        nameId: first.nameId,
        category: first.nameId === null ? first.category : null,
        label: first.name ?? CATEGORIES[first.category].label,
        categories: CATEGORY_IDS.filter((one) => group.some((row) => row.category === one)),
        total: fromCents(sumOf(group)),
      };
    });
}

export function summarizeProperty(rows: SummaryRow[]): PropertySummary {
  const [first] = rows;
  const inCategory = (one: CategoryId) => rows.filter((row) => row.category === one);
  return {
    propertyId: first?.propertyId ?? null,
    property:
      first?.street && first.city
        ? propertyLabel({ street: first.street, city: first.city })
        : 'Not assigned',
    lines: CATEGORY_IDS.filter((one) => inCategory(one).length > 0).map((one) => ({
      category: one,
      label: CATEGORIES[one].label,
      scheduleELine: CATEGORIES[one].scheduleELine,
      total: fromCents(sumOf(inCategory(one))),
    })),
    names: byName(rows),
    deductibleTotal: fromCents(sumOf(rows.filter((row) => isDeductible(row.category)))),
    improvementTotal: fromCents(sumOf(inCategory('improvement'))),
    principalTotal: fromCents(sumOf(inCategory('principal'))),
  };
}

export async function yearOfExpenses(ctx: ClusterContext, inYear: number): Promise<SummaryRow[]> {
  const { results } = await ctx.db
    .prepare(
      `SELECT e.property_id AS propertyId, p.street, p.city, e.category, e.name_id AS nameId, n.name,
              sum(e.amount_cents) AS cents
       FROM expenses e LEFT JOIN properties p ON p.id = e.property_id LEFT JOIN expense_names n ON n.id = e.name_id
       WHERE e.cluster_id = ? AND substr(e.spent_on, 1, 4) = ?
       GROUP BY e.property_id, e.category, e.name_id
       ORDER BY p.created_at IS NULL, p.created_at, p.rowid`,
    )
    .bind(ctx.clusterId, String(inYear))
    .all<SummaryRow>();
  return results;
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
        .union([category, z.literal(DEDUCTIBLE), z.literal(LOANS)])
        .optional()
        .describe(
          'One category, "deductible" for everything except improvements and loan principal, or "loans" for whole loan payments',
        ),
      nameId: id
        .nullable()
        .optional()
        .describe('One of the owner’s own names. Null for expenses without a name'),
      vendor: line(200).optional().describe('Whoever was paid, however their name was capitalized'),
      hasReceipt: z.boolean().optional(),
      paymentId: id.optional().describe('Every part of one payment'),
      expenseId: id.optional().describe('Only this one'),
      limit: z.number().int().min(1).max(500).default(100),
      offset: z.number().int().min(0).default(0),
    }),
    role: 'viewer',
    findCluster: async (_db, input) => input.clusterId,
    async read(ctx, input): Promise<ExpenseList> {
      const isAt = (column: string, value: string | null | undefined, at: string) =>
        value === null ? `e.${column} IS ${at}` : `(${at} IS NULL OR e.${column} = ${at})`;
      const matches = `e.cluster_id = ?1 AND ${isAt('property_id', input.propertyId, '?2')}
        AND (?3 IS NULL OR substr(e.spent_on, 1, 4) = ?3)
        AND (?4 IS NULL OR e.category IN (SELECT value FROM json_each(?4)))
        AND ${isAt('name_id', input.nameId, '?5')}
        AND (?6 IS NULL OR trim(e.vendor) = trim(?6) COLLATE NOCASE)
        AND (?7 IS NULL OR EXISTS (SELECT 1 FROM files WHERE ${filesOf('e')}) = ?7)
        AND (?8 IS NULL OR e.payment_id = ?8) AND (?9 IS NULL OR e.id = ?9)`;
      const values = [
        ctx.clusterId,
        input.propertyId ?? null,
        input.year === undefined ? null : String(input.year),
        input.category === undefined ? null : JSON.stringify(categoriesIn(input.category)),
        input.nameId ?? null,
        input.vendor ?? null,
        input.hasReceipt === undefined ? null : Number(input.hasReceipt),
        input.paymentId ?? null,
        input.expenseId ?? null,
      ];
      const [totals, page] = await Promise.all([
        ctx.db
          .prepare(
            `SELECT count(*) AS count, COALESCE(sum(e.amount_cents), 0) AS cents FROM expenses e WHERE ${matches}`,
          )
          .bind(...values)
          .first<{ count: number; cents: number }>(),
        ctx.db
          .prepare(`${SELECT_EXPENSE} WHERE ${matches} ${NEWEST_FIRST} LIMIT ?10 OFFSET ?11`)
          .bind(...values, input.limit, input.offset)
          .all<ExpenseRow>(),
      ]);
      return {
        expenses: page.results.map(presentExpense),
        count: totals?.count ?? 0,
        total: fromCents(totals?.cents ?? 0),
      };
    },
  }),

  clusterChange({
    name: 'create_expense',
    description:
      'Record money spent on a rental. Improvements are kept apart because they are depreciated. When one payment covers several things, such as a mortgage, use create_payment.',
    input: createInput,
    role: 'manager',
    findCluster: async (_db, input) => input.clusterId,
    access: 'write',
    async change(ctx, { clusterId, ...typed }) {
      await requireProperties(ctx, [typed.propertyId]);
      const [fields] = await withCategories(ctx, [typed]);
      if (!fields) throw new Error('An expense always has fields');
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
          ...tieNames(ctx, fields.name ? [{ expenseId, name: fields.name, category: fields.category }] : []),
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
    description:
      'Change an expense. Send only the fields to change. Null clears an optional field. On one part of a payment, a new date, vendor, or noReceipt counts for the whole payment.',
    input: updateInput,
    role: 'manager',
    findCluster: (db, input) => clusterOf(db, 'expenses', input.expenseId),
    access: 'write',
    async change(ctx, { expenseId, name: newName, ...fields }) {
      const columns = expenseColumns(fields);
      if (Object.keys(columns).length === 0 && newName === undefined) {
        throw new AppError('invalid_input', 'Say what to change.');
      }
      await requireProperties(ctx, [fields.propertyId]);
      const before = await findExpense(ctx, expenseId);
      const now = ctx.now.toISOString();
      const own = assignments({
        ...columns,
        ...(newName === null ? { name_id: null } : {}),
        updated_at: now,
      });
      const { spentOn, vendor, noReceipt } = fields;
      const common = expenseColumns({ spentOn, vendor, noReceipt });
      const shared = assignments({ ...common, updated_at: now });
      const isShared = before.paymentId !== null && Object.keys(common).length > 0;
      return {
        statements: [
          ctx.db
            .prepare(`UPDATE expenses SET ${own.set} WHERE id = ? AND cluster_id = ?`)
            .bind(...own.values, expenseId, ctx.clusterId),
          ...(isShared
            ? [
                ctx.db
                  .prepare(`UPDATE expenses SET ${shared.set} WHERE payment_id = ? AND cluster_id = ?`)
                  .bind(...shared.values, before.paymentId, ctx.clusterId),
              ]
            : []),
          ...tieNames(
            ctx,
            newName ? [{ expenseId, name: newName, category: fields.category ?? before.category }] : [],
          ),
        ],
        refused: notFound('expense'),
        summary: `Edit expense ${expenseLabel({ ...before, cents: before.amountCents })}`,
        targetId: expenseId,
        before: presentExpense(before),
        result: { id: expenseId },
      };
    },
  }),

  clusterChange({
    name: 'delete_expense',
    description:
      'Permanently delete an expense and its receipts. When it is one part of a payment, the whole payment goes.',
    input: z.strictObject({
      expenseId: id,
      keepsReceipts: z.boolean().default(false).describe('Leaves its receipts in the mailbox'),
    }),
    role: 'manager',
    findCluster: (db, input) => clusterOf(db, 'expenses', input.expenseId),
    access: 'approval',
    async change(ctx, { expenseId, keepsReceipts }) {
      const before = await findExpense(ctx, expenseId);
      const parts = await partsOf(ctx, before);
      const what =
        before.paymentCents === null
          ? `expense ${expenseLabel({ ...before, cents: before.amountCents })}`
          : `payment ${paymentLabel({ ...before, cents: before.paymentCents }, parts.length)}`;
      const receiptsKept = keepsReceipts ? before.fileCount : 0;
      const whole = [expenseId, before.paymentId, ctx.clusterId];
      const remove = ctx.db
        .prepare('DELETE FROM expenses WHERE (id = ?1 OR payment_id = ?2) AND cluster_id = ?3')
        .bind(...whole);
      const setReceiptsFree = ctx.db
        .prepare(
          `UPDATE files SET expense_id = NULL
           WHERE cluster_id = ?3 AND expense_id IN (SELECT id FROM expenses WHERE id = ?1 OR payment_id = ?2)`,
        )
        .bind(...whole);
      return {
        statements: receiptsKept > 0 ? [setReceiptsFree, remove] : [remove],
        refused: notFound('expense'),
        summary: `Delete ${what}${alongWith([before.fileCount - receiptsKept, 'file'])}`,
        targetId: expenseId,
        before: parts.length === 1 ? presentExpense(before) : { parts: parts.map(presentExpense) },
        afterwards: () => sweepDeletedFiles(ctx.db, ctx.files, ctx.now),
        result: { deleted: true, receiptsKept },
      };
    },
  }),

  clusterRead({
    name: 'summarize_expenses',
    description:
      "Add up a year of expenses for each property twice: by IRS Schedule E line, and by the owner's own names. Line numbers are from the 2026 form. Improvements are totaled apart because they are depreciated, not deducted at once, and loan principal because it is never deducted. paidFromEscrow is tax and insurance that a lender paid out of the loan payments, so that money went out once and is in the totals twice. This is a summary for the owner's tax preparer, not tax advice.",
    input: z.strictObject({ clusterId: id, year }),
    role: 'viewer',
    findCluster: async (_db, input) => input.clusterId,
    async read(ctx, input): Promise<YearSummary> {
      const [rows, fromEscrow] = await Promise.all([
        yearOfExpenses(ctx, input.year),
        paidFromEscrow(ctx, input.year),
      ]);
      const byProperty = Map.groupBy(rows, (row) => row.propertyId);
      return {
        year: input.year,
        properties: [...byProperty.values()].map(summarizeProperty),
        paidFromEscrow: fromEscrow,
      };
    },
  }),
];
