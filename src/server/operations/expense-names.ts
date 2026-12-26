import { z } from 'zod';
import { CATEGORIES, type CategoryId, taxLine } from '../../shared/categories.ts';
import { NEVER_BY_ITSELF } from '../../shared/habits.ts';
import { fromCents } from '../../shared/money.ts';
import type { ExpenseName } from '../../shared/records.ts';
import type { ClusterContext } from '../context.ts';
import { AppError, notFound } from '../errors.ts';
import { clusterChange, clusterRead } from '../operation.ts';
import { category, date, expenseName, id } from './fields.ts';
import { assignments, clusterOf, countOf, withoutUndefined } from './sql.ts';

type NameRow = Omit<ExpenseName, 'total'> & { cents: number };

const SELECT_NAME = `
  SELECT n.id, n.name, n.category, count(e.id) AS count, COALESCE(sum(e.amount_cents), 0) AS cents,
         max(e.spent_on) AS lastUsedOn, COALESCE(sum(e.category <> n.category), 0) AS elsewhere
  FROM expense_names n LEFT JOIN expenses e ON e.name_id = n.id`;

const present = ({ cents, ...row }: NameRow): ExpenseName => ({ ...row, total: fromCents(cents) });

async function findName(ctx: ClusterContext, nameId: string): Promise<NameRow> {
  const row = await ctx.db
    .prepare(`${SELECT_NAME} WHERE n.id = ? AND n.cluster_id = ? GROUP BY n.id`)
    .bind(nameId, ctx.clusterId)
    .first<NameRow>();
  if (!row) throw notFound('name');
  return row;
}

/** The usual tax line of each name the owner already uses, by the name in lowercase. */
export async function usualCategories(ctx: ClusterContext): Promise<Map<string, CategoryId>> {
  const { results } = await ctx.db
    .prepare('SELECT name, category FROM expense_names WHERE cluster_id = ?')
    .bind(ctx.clusterId)
    .all<{ name: string; category: CategoryId }>();
  return new Map(results.map((row) => [row.name.toLowerCase(), row.category]));
}

export interface NamedExpense {
  expenseId: string;
  name: string;
  /** Where the name is tied when it is new. */
  category: CategoryId;
}

/**
 * Puts the owner's own names on expenses, and remembers new names with their tax line.
 * Has to come after the statements that write the expenses.
 */
export function tieNames(ctx: ClusterContext, named: NamedExpense[]): D1PreparedStatement[] {
  if (named.length === 0) return [];
  const rows = JSON.stringify(named.map((one) => ({ ...one, nameId: crypto.randomUUID() })));
  return [
    ctx.db
      .prepare(
        `INSERT INTO expense_names (id, cluster_id, name, category, created_at)
         SELECT value ->> '$.nameId', ?2, value ->> '$.name', value ->> '$.category', ?3 FROM json_each(?1)
         WHERE EXISTS (SELECT 1 FROM expenses WHERE id = value ->> '$.expenseId' AND cluster_id = ?2)
         ON CONFLICT (cluster_id, name) DO NOTHING`,
      )
      .bind(rows, ctx.clusterId, ctx.now.toISOString()),
    ctx.db
      .prepare(
        `UPDATE expenses SET name_id = n.id
         FROM json_each(?1) AS typed JOIN expense_names n ON n.name = typed.value ->> '$.name'
         WHERE n.cluster_id = ?2 AND expenses.cluster_id = ?2 AND expenses.id = typed.value ->> '$.expenseId'`,
      )
      .bind(rows, ctx.clusterId),
  ];
}

const nameTaken = (name: string) =>
  new AppError(
    'conflict',
    `You already use “${name}”. To put the two together, remove one and move its expenses to the other.`,
  );

const IS_FREE = 'NOT EXISTS (SELECT 1 FROM expense_names WHERE cluster_id = ? AND name = ? AND id <> ?)';

export const expenseNameOperations = [
  clusterRead({
    name: 'list_expense_names',
    description:
      'List the owner\'s own names for expenses. Each one, such as "Pool guy", comes with the tax line it usually goes on. Use these names when you record an expense, so the owner sees their own words.',
    input: z.strictObject({ clusterId: id }),
    role: 'viewer',
    findCluster: async (_db, input) => input.clusterId,
    async read(ctx): Promise<ExpenseName[]> {
      const { results } = await ctx.db
        .prepare(`${SELECT_NAME} WHERE n.cluster_id = ? GROUP BY n.id ORDER BY n.name`)
        .bind(ctx.clusterId)
        .all<NameRow>();
      return results.map(present);
    },
  }),

  clusterChange({
    name: 'create_expense_name',
    description:
      'Add one of the owner’s own names for expenses, tied to a tax line. Not needed before recording an expense: a new name there is remembered too.',
    input: z.strictObject({ clusterId: id, name: expenseName, category }),
    role: 'manager',
    findCluster: async (_db, input) => input.clusterId,
    access: 'write',
    async change(ctx, { name, category: usual }) {
      const nameId = crypto.randomUUID();
      return {
        statements: [
          ctx.db
            .prepare(
              `INSERT INTO expense_names (id, cluster_id, name, category, created_at)
               SELECT ?, ?, ?, ?, ? WHERE ${IS_FREE}`,
            )
            .bind(nameId, ctx.clusterId, name, usual, ctx.now.toISOString(), ctx.clusterId, name, nameId),
        ],
        refused: nameTaken(name),
        summary: `Add the name “${name}”, ${CATEGORIES[usual].label}`,
        targetId: nameId,
        result: { id: nameId },
      };
    },
  }),

  clusterChange({
    name: 'update_expense_name',
    description:
      'Rename one of the owner’s names for expenses, or tie it to another tax line. A new name shows on its past expenses too. Past expenses keep their tax line unless you say to move them. Ask the person before moving any from a year whose taxes are filed.',
    input: z.strictObject({
      nameId: id,
      name: expenseName.optional(),
      category: category.optional(),
      moveExpensesSince: date
        .optional()
        .describe(
          'Also move its expenses from this day on to the new tax line. Those on some other line than its usual one stay where they are',
        ),
    }),
    role: 'manager',
    findCluster: (db, input) => clusterOf(db, 'expense_names', input.nameId),
    access: 'write',
    async change(ctx, { nameId, name, category: usual, moveExpensesSince }) {
      const { set, values } = assignments(withoutUndefined({ name, category: usual }));
      if (moveExpensesSince !== undefined && usual === undefined) {
        throw new AppError('invalid_input', 'Say which tax line to move the expenses to.');
      }
      const before = await findName(ctx, nameId);
      const moving = usual !== undefined && usual !== before.category ? moveExpensesSince : undefined;
      const moved =
        moving === undefined
          ? 0
          : ((await ctx.db
              .prepare(
                'SELECT count(*) AS count FROM expenses WHERE name_id = ? AND category = ? AND spent_on >= ?',
              )
              .bind(nameId, before.category, moving)
              .first<number>('count')) ?? 0);
      const changes = [
        name !== undefined && name !== before.name && `call it “${name}”`,
        usual !== undefined && usual !== before.category && `put it on ${taxLine(usual)}`,
        moved > 0 && `move ${countOf(moved, 'expense')}`,
      ].filter((words) => words !== false);
      return {
        statements: [
          ctx.db
            .prepare(`UPDATE expense_names SET ${set} WHERE id = ? AND cluster_id = ? AND ${IS_FREE}`)
            .bind(...values, nameId, ctx.clusterId, ctx.clusterId, name ?? before.name, nameId),
          ...(moving === undefined
            ? []
            : [
                ctx.db
                  .prepare(
                    `UPDATE expenses SET category = ?1, updated_at = ?2
                     WHERE name_id = ?3 AND category = ?4 AND spent_on >= ?5
                       AND EXISTS (SELECT 1 FROM expense_names WHERE id = ?3 AND category = ?1)`,
                  )
                  .bind(usual, ctx.now.toISOString(), nameId, before.category, moving),
              ]),
          ...(usual === undefined
            ? []
            : [
                ctx.db
                  .prepare(
                    `UPDATE habits SET category = ?1, is_on = CASE WHEN ?4 THEN 0 ELSE is_on END
                     WHERE name_id = ?2 AND category = ?3
                       AND EXISTS (SELECT 1 FROM expense_names WHERE id = ?2 AND category = ?1)`,
                  )
                  .bind(usual, nameId, before.category, Number(NEVER_BY_ITSELF.includes(usual))),
              ]),
        ],
        refused: nameTaken(name ?? before.name),
        summary: `Change the name “${before.name}”${changes.length > 0 ? `: ${changes.join(', ')}` : ''}`,
        targetId: nameId,
        before: present(before),
        result: { id: nameId, moved },
      };
    },
  }),

  clusterChange({
    name: 'delete_expense_name',
    description:
      'Remove one of the owner’s names for expenses. Its expenses stay on their tax lines, and can take another name instead, which is how to put two names together.',
    input: z.strictObject({
      nameId: id,
      moveToNameId: id.optional().describe('The name its expenses take instead'),
    }),
    role: 'manager',
    findCluster: (db, input) => clusterOf(db, 'expense_names', input.nameId),
    access: 'approval',
    async change(ctx, { nameId, moveToNameId }) {
      if (nameId === moveToNameId)
        throw new AppError('invalid_input', 'Choose another name to move them to.');
      const before = await findName(ctx, nameId);
      const next = moveToNameId === undefined ? null : await findName(ctx, moveToNameId);
      const fate = next
        ? `, and call its ${countOf(before.count, 'expense')} “${next.name}”`
        : before.count > 0
          ? `, used by ${countOf(before.count, 'expense')}`
          : '';
      return {
        statements: [
          ctx.db
            .prepare('UPDATE expense_names SET category = category WHERE id = ? AND cluster_id = ?')
            .bind(nameId, ctx.clusterId),
          ctx.db.prepare('UPDATE expenses SET name_id = ? WHERE name_id = ?').bind(next?.id ?? null, nameId),
          ctx.db.prepare('UPDATE habits SET name_id = ? WHERE name_id = ?').bind(next?.id ?? null, nameId),
          ctx.db.prepare('DELETE FROM expense_names WHERE id = ?').bind(nameId),
        ],
        refused: notFound('name'),
        summary: `Remove the name “${before.name}”${fate}`,
        targetId: nameId,
        before: present(before),
        result: { deleted: true },
      };
    },
  }),
];
