import { z } from 'zod';
import { CATEGORIES, type CategoryId } from '../../shared/categories.ts';
import { daysAfter } from '../../shared/dates.ts';
import { localDate } from '../../shared/format.ts';
import { fromCents } from '../../shared/money.ts';
import type { Tenant } from '../../shared/records.ts';
import {
  type AgentLine,
  HOME_TIME_ZONE,
  type Listed,
  type RentLine,
  type RepairLine,
  type SpentLine,
  type WeekReport,
} from '../../shared/report.ts';
import { type AccountContext, NOT_AGENTS } from '../context.ts';
import { AppError } from '../errors.ts';
import { accountChange, accountRead } from '../operation.ts';
import { isTimeZone, momentOf, nextMonday } from '../time-zones.ts';
import { date } from './fields.ts';
import { readHome } from './home.ts';
import { placeOf, tenantNames } from './leases.ts';
import { MINE } from './needs.ts';

const DAYS = 7;
const MOST_LINES = 20;

const timeZone = z
  .string()
  .max(64)
  .refine(isTimeZone, 'Use a time zone such as America/Chicago')
  .optional()
  .describe('Where the person is, such as "America/New_York". Leave out for Texas.');

type Place = Parameters<typeof placeOf>[0];
type Counted<Row> = Row & { count: number };
type RentRow = Counted<Omit<RentLine, 'who' | 'place' | 'amount'> & Place> & {
  tenantsJson: string;
  cents: number;
  total: number;
};
type SpentRow = Counted<Omit<SpentLine, 'what' | 'amount'>> & {
  title: string | null;
  vendor: string | null;
  category: CategoryId;
  parts: number;
  cents: number;
  total: number;
};
type RepairRow = Counted<Omit<RepairLine, 'place' | 'cost'> & Place> & { cents: number | null };
type AgentRow = Counted<AgentLine>;
type EmailRow = NonNullable<WeekReport['email']>;

function listed<Row extends { count: number }, Line>(rows: Row[], toLine: (row: Row) => Line): Listed<Line> {
  return { count: rows[0]?.count ?? 0, lines: rows.map(toLine) };
}

interface Span {
  from: string;
  through: string;
  timeZone: string;
}

/** Each counts every row it finds, and returns the first few. */
function queries({ db, actor }: AccountContext, { from, through, timeZone: zone }: Span) {
  const start = momentOf(from, 0, zone).toISOString();
  const end = momentOf(daysAfter(through, 1), 0, zone).toISOString();
  const find = (sql: string, ...values: string[]) =>
    db.prepare(`${sql} LIMIT ${MOST_LINES}`).bind(actor.userId, ...values);
  return [
    find(
      `SELECT e.id, e.lease_id AS leaseId, l.tenants_json AS tenantsJson, p.street, p.nickname, u.name AS unit,
              e.amount_cents AS cents, e.happened_on AS "on", count(*) OVER () AS count,
              sum(e.amount_cents) OVER () AS total
       FROM rent_entries e JOIN leases l ON l.id = e.lease_id JOIN properties p ON p.id = l.property_id
       LEFT JOIN units u ON u.id = l.unit_id
       WHERE e.cluster_id IN (${MINE}) AND e.kind = 'payment' AND e.happened_on BETWEEN ?2 AND ?3
       ORDER BY e.happened_on, e.rowid`,
      from,
      through,
    ),
    find(
      `SELECT min(e.id) AS id, e.description AS title, e.vendor, e.category, count(*) AS parts, COALESCE(p.nickname, p.street) AS place,
              sum(e.amount_cents) AS cents, e.spent_on AS "on", count(*) OVER () AS count,
              sum(sum(e.amount_cents)) OVER () AS total
       FROM expenses e LEFT JOIN properties p ON p.id = e.property_id
       WHERE e.cluster_id IN (${MINE}) AND e.spent_on BETWEEN ?2 AND ?3
       GROUP BY COALESCE(e.payment_id, e.id)
       ORDER BY cents DESC, min(e.rowid)`,
      from,
      through,
    ),
    find(
      `SELECT r.id, r.title, p.street, p.nickname, u.name AS unit, count(*) OVER () AS count,
              CASE WHEN r.done_on <= ?3 THEN r.done_on END AS doneOn,
              CASE WHEN r.done_on <= ?3 THEN e.amount_cents END AS cents
       FROM repairs r JOIN properties p ON p.id = r.property_id LEFT JOIN units u ON u.id = r.unit_id
       LEFT JOIN expenses e ON e.id = r.expense_id
       WHERE r.cluster_id IN (${MINE})
         AND (r.done_on BETWEEN ?2 AND ?3 OR (r.created_at >= ?4 AND r.created_at < ?5))
       ORDER BY doneOn IS NULL, doneOn, r.created_at`,
      from,
      through,
      start,
      end,
    ),
    find(
      `SELECT id, agent_name AS agent, summary, house_rule AS houseRule, created_at AS at, count(*) OVER () AS count FROM activity_log
       WHERE agent_name IS NOT NULL AND created_at >= ?2 AND created_at < ?3
         AND agent_name NOT IN (SELECT value FROM json_each(?4)) AND (cluster_id IN (${MINE}) OR (cluster_id IS NULL AND user_id = ?1))
       ORDER BY created_at DESC, rowid DESC`,
      start,
      end,
      JSON.stringify(NOT_AGENTS),
    ),
    db
      .prepare(
        `SELECT u.email AS "to", r.time_zone AS timeZone, r.next_at AS nextAt
         FROM report_emails r JOIN "user" u ON u.id = r.user_id WHERE r.user_id = ?1`,
      )
      .bind(actor.userId),
  ];
}

export async function readReport(ctx: AccountContext, through: string, zone: string): Promise<WeekReport> {
  const from = daysAfter(through, 1 - DAYS);
  const [[rent, spent, repairs, agents, email], home] = await Promise.all([
    ctx.db.batch(queries(ctx, { from, through, timeZone: zone })),
    readHome(ctx, localDate(ctx.now, zone)),
  ]);
  const rentRows = (rent?.results ?? []) as RentRow[];
  const spentRows = (spent?.results ?? []) as SpentRow[];
  return {
    from,
    through,
    rent: {
      total: fromCents(rentRows[0]?.total ?? 0),
      ...listed(rentRows, ({ id, leaseId, tenantsJson, cents, on, ...at }) => ({
        id,
        leaseId,
        who: tenantNames(JSON.parse(tenantsJson) as Tenant[]),
        place: placeOf(at),
        amount: fromCents(cents),
        on,
      })),
    },
    spent: {
      total: fromCents(spentRows[0]?.total ?? 0),
      ...listed(spentRows, ({ id, title, vendor, category, parts, place, cents, on }) => ({
        id,
        what: (parts > 1 ? vendor : (title ?? vendor)) ?? CATEGORIES[category].label,
        place,
        amount: fromCents(cents),
        on,
      })),
    },
    repairs: listed((repairs?.results ?? []) as RepairRow[], ({ id, title, doneOn, cents, ...at }) => ({
      id,
      title,
      place: placeOf(at),
      doneOn,
      cost: cents === null ? null : fromCents(cents),
    })),
    agents: listed((agents?.results ?? []) as AgentRow[], ({ id, agent, summary, houseRule, at }) => ({
      id,
      agent,
      summary,
      houseRule,
      at,
    })),
    open: home.homes
      .filter(({ needs }) => needs.length > 0)
      .map(({ id, nickname, street, needs }) => ({ propertyId: id, place: nickname ?? street, needs })),
    mailbox: home.mailbox,
    email: (email?.results[0] as EmailRow | undefined) ?? null,
  };
}

export const reportOperations = [
  accountRead({
    name: 'get_report',
    description:
      'Seven days of all the rentals in one look. It has the rent that came in, what was spent, repairs reported and fixed, and what AI agents did, plus everything that is open now. Good for "how was my week?". Counts and totals are complete; each list holds the first 20.',
    input: z.strictObject({
      through: date.optional().describe('The last of the seven days. Leave out for today.'),
      timeZone,
    }),
    read: (ctx, { through, timeZone: zone = HOME_TIME_ZONE }): Promise<WeekReport> =>
      readReport(ctx, through ?? localDate(ctx.now, zone), zone),
  }),

  accountChange({
    name: 'set_report_email',
    description:
      'Start or stop emailing the person this report every Monday at 7 in the morning, for the week before. It only ever goes to the address they sign in with, and a week with nothing in it is skipped.',
    input: z.strictObject({ isOn: z.boolean(), timeZone }),
    access: 'write',
    async change(ctx, { isOn, timeZone: zone = HOME_TIME_ZONE }) {
      const { userId } = ctx.actor;
      const nextAt = nextMonday(ctx.now, zone).toISOString();
      return {
        statements: [
          isOn
            ? ctx.db
                .prepare(
                  `INSERT INTO report_emails (user_id, time_zone, next_at, created_at) VALUES (?, ?, ?, ?)
                   ON CONFLICT (user_id) DO UPDATE SET time_zone = excluded.time_zone, next_at = excluded.next_at
                   WHERE time_zone <> excluded.time_zone`,
                )
                .bind(userId, zone, nextAt, ctx.now.toISOString())
            : ctx.db.prepare('DELETE FROM report_emails WHERE user_id = ?').bind(userId),
        ],
        refused: new AppError(
          'conflict',
          isOn ? 'The Monday report is already on.' : 'The Monday report is already off.',
        ),
        summary: isOn ? 'Start the Monday report by email' : 'Stop the Monday report by email',
        targetId: userId,
        result: { isOn, nextAt: isOn ? nextAt : null },
      };
    },
  }),
];
