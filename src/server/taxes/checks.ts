import { daysAfter } from '../../shared/dates.ts';
import type { PageNeed } from '../../shared/home.ts';
import type { CountyRoll, PropertyTaxes, ProtestStatus, TaxCaseSummary } from '../../shared/taxes.ts';
import { type AtProperty, MINE, type NeedSource } from '../operations/needs.ts';
import { insertMany } from '../operations/sql.ts';
import { protestDeadline } from './deadline.ts';
import { readRolls, readTaxes, SELECT_TAX_PROPERTY, type TaxProperty } from './standing.ts';

/** Notices come out in April and protests are due in the middle of May. */
const DAYS_AHEAD = 45;
const PROPERTIES_PER_RUN = 100;

/** Changes whenever a county's data is loaded again. */
const versionOf = (rolls: readonly CountyRoll[]): string =>
  rolls.map(({ county, loadedAt }) => `${county} ${loadedAt}`).join(', ');

/** Remembers what the comparisons said, for the home screen. */
export async function rememberChecks(
  db: D1Database,
  rolls: readonly CountyRoll[],
  taxes: readonly PropertyTaxes<TaxCaseSummary>[],
  now: Date,
): Promise<void> {
  if (rolls.length === 0 || taxes.length === 0) return;
  const rows = taxes.map(({ propertyId, case: taxCase }) => ({
    property_id: propertyId,
    tax_year: taxCase?.home.taxYear ?? null,
    verdict: taxCase?.verdict ?? null,
    yearly_saving: taxCase?.savings?.usually ?? null,
    data_version: versionOf(rolls),
    checked_at: now.toISOString(),
  }));
  await db.batch([
    db
      .prepare('DELETE FROM tax_checks WHERE property_id IN (SELECT value FROM json_each(?))')
      .bind(JSON.stringify(rows.map((row) => row.property_id))),
    insertMany(
      db,
      'tax_checks',
      rows,
      `EXISTS (SELECT 1 FROM properties WHERE id = value ->> '$.property_id')`,
    ),
  ]);
}

/** Looks again at properties that are new, that changed, or whose county has new data. Runs every hour. */
export async function checkTaxes(db: D1Database, counties: D1Database | null, now: Date): Promise<void> {
  const rolls = await readRolls(counties);
  if (rolls.length === 0) return;
  const { results } = await db
    .prepare(
      `${SELECT_TAX_PROPERTY} LEFT JOIN tax_checks c ON c.property_id = p.id
       WHERE c.property_id IS NULL OR c.data_version <> ?1 OR c.checked_at < max(
         p.updated_at, COALESCE(s.updated_at, ''),
         COALESCE((SELECT max(updated_at) FROM protests WHERE property_id = p.id), ''))
       ORDER BY c.checked_at LIMIT ${PROPERTIES_PER_RUN}`,
    )
    .bind(versionOf(rolls))
    .all<TaxProperty>();
  const taxes = await readTaxes(counties, rolls, results, now.toISOString().slice(0, 10));
  await rememberChecks(db, rolls, taxes, now);
}

interface TaxNeedRow {
  propertyId: string;
  taxYear: number;
  /** Null when nobody has started a protest. */
  status: ProtestStatus | null;
  noticeDate: string | null;
  hearingAt: string | null;
  yearlySaving: number | null;
}

type TaxNeed = AtProperty<PageNeed>;

function filingNeed(row: TaxNeedRow): TaxNeed {
  const { propertyId, taxYear, status, noticeDate, yearlySaving } = row;
  return {
    kind: 'protest',
    id: `${propertyId} ${taxYear}`,
    recordId: propertyId,
    propertyId,
    title: status === 'prepared' ? 'Send your tax protest' : 'Your county value looks high',
    amount: yearlySaving ? `${yearlySaving}.00` : null,
    due: protestDeadline(taxYear, noticeDate),
    since: null,
  };
}

function hearingNeed({ propertyId, hearingAt }: TaxNeedRow): TaxNeed[] {
  if (hearingAt === null) return [];
  return [
    {
      kind: 'hearing',
      id: `${propertyId} hearing`,
      recordId: propertyId,
      propertyId,
      title: 'Tax protest hearing',
      amount: null,
      due: hearingAt.slice(0, 10),
      since: null,
    },
  ];
}

/** Protests worth filing while there is still time, and hearings coming up. */
export const taxNeeds: NeedSource = {
  statement: (ctx) =>
    ctx.db
      .prepare(
        `SELECT t.property_id AS propertyId, t.tax_year AS taxYear, t.status, t.notice_date AS noticeDate,
                t.hearing_at AS hearingAt, c.yearly_saving AS yearlySaving
         FROM protests t LEFT JOIN tax_checks c ON c.property_id = t.property_id AND c.tax_year = t.tax_year
         WHERE t.cluster_id IN (${MINE}) AND t.status IN ('prepared', 'filed', 'hearing')
         UNION ALL
         SELECT c.property_id, c.tax_year, NULL, NULL, NULL, c.yearly_saving
         FROM tax_checks c JOIN properties p ON p.id = c.property_id
         WHERE p.cluster_id IN (${MINE}) AND c.verdict = 'protest'
           AND NOT EXISTS (SELECT 1 FROM protests WHERE property_id = c.property_id AND tax_year = c.tax_year)`,
      )
      .bind(ctx.actor.userId),
  read: (rows, today) =>
    (rows as TaxNeedRow[])
      .flatMap((row) =>
        row.status === null || row.status === 'prepared' ? filingNeed(row) : hearingNeed(row),
      )
      .filter(({ due }) => due !== null && due >= today && due <= daysAfter(today, DAYS_AHEAD)),
};
