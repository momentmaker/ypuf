import { TAX_BILL_TITLE } from '../../shared/bills.ts';
import { fromCents } from '../../shared/money.ts';
import { type CountyHome, USUAL_TAX_RATE } from '../../shared/taxes.ts';
import { type AccountContext, YPUF_NAME } from '../context.ts';
import { execute } from '../execute.ts';
import { COVERED_STATE, homesOf, SELECT_TAX_PROPERTY, type TaxProperty } from './standing.ts';

const MOST_PER_RUN = 50;
/** Texas counties send bills from October on, and most have by the middle of November. */
const FIRST_DAY = '10-15';
/** Tax Code section 31.02: a bill is late on February 1. */
const DUE = '01-31';
/** A payment from here on is for this year's bill, and not for last year's. */
const PAID_FROM = '10-01';

interface BillSeason {
  taxYear: number;
  dueOn: string;
}

/** Null from February until the next bills are about to come. */
function billSeason(today: string): BillSeason | null {
  const [year, day] = [Number(today.slice(0, 4)), today.slice(5)];
  if (day >= FIRST_DAY) return { taxYear: year, dueOn: `${year + 1}-${DUE}` };
  return day <= DUE ? { taxYear: year - 1, dueOn: `${year}-${DUE}` } : null;
}

interface BilledProperty extends TaxProperty {
  userId: string;
  paidLastTimeCents: number | null;
}

/** An estimate shouldn't look like the real thing. */
function toRoundDollars(dollars: number): string | null {
  const rounded = Math.round(dollars / 100) * 100;
  return rounded > 0 ? fromCents(rounded * 100) : null;
}

/** The owner's own rate says it best. Then what they paid last time, and then what most homes pay. */
function estimateTax(property: BilledProperty, home: CountyHome | null): string | null {
  const { taxRate, paidLastTimeCents } = property;
  const atRate = (rate: number) => home && (home.appraisedValue * rate) / 100;
  const change = home?.lastYearValue ? home.appraisedValue / home.lastYearValue : 1;
  const lastTime = paidLastTimeCents === null ? null : (paidLastTimeCents / 100) * change;
  const dollars = (taxRate === null ? lastTime : (atRate(taxRate) ?? lastTime)) ?? atRate(USUAL_TAX_RATE);
  return dollars === null ? null : toRoundDollars(dollars);
}

async function propertiesWithoutBill(db: D1Database, { taxYear }: BillSeason): Promise<BilledProperty[]> {
  const { results } = await db
    .prepare(
      `SELECT * FROM (
         SELECT t.*, (
             SELECT m.user_id FROM memberships m JOIN properties p ON p.id = t.propertyId
             WHERE m.cluster_id = t.clusterId AND m.role IN ('manager', 'admin')
             ORDER BY m.user_id = p.account_id DESC, m.role = 'admin' DESC, m.created_at LIMIT 1) AS userId, (
             SELECT sum(amount_cents) FROM expenses
             WHERE property_id = t.propertyId AND category = 'taxes' AND spent_on >= ?3 AND spent_on < ?2
             HAVING sum(amount_cents) > 0) AS paidLastTimeCents
         FROM (${SELECT_TAX_PROPERTY}
               WHERE p.state = '${COVERED_STATE}' AND COALESCE(s.lender_pays, 0) = 0
                 AND COALESCE(s.billed_year, 0) < ?1) t
         WHERE NOT EXISTS (
             SELECT 1 FROM bills WHERE property_id = t.propertyId
               AND ((category = 'taxes' AND due_on >= ?2) OR (loan_escrow_cents IS NOT NULL AND expense_id IS NULL)))
           AND NOT EXISTS (
             SELECT 1 FROM expenses
             WHERE property_id = t.propertyId AND category = 'taxes' AND amount_cents > 0 AND spent_on >= ?2))
       WHERE userId IS NOT NULL LIMIT ${MOST_PER_RUN}`,
    )
    .bind(taxYear, `${taxYear}-${PAID_FROM}`, `${taxYear - 1}-${PAID_FROM}`)
    .all<BilledProperty>();
  return results;
}

function rememberYear(
  { db, now }: Pick<AccountContext, 'db' | 'now'>,
  taxYear: number,
  property: TaxProperty,
) {
  return db
    .prepare(
      `INSERT INTO tax_settings (property_id, cluster_id, billed_year, updated_at)
       SELECT id, cluster_id, ?2, ?3 FROM properties WHERE id = ?1
       ON CONFLICT (property_id) DO UPDATE SET billed_year = ?2`,
    )
    .bind(property.propertyId, taxYear, now.toISOString())
    .run();
}

/** Puts this year's property tax bill on the list of every Texas rental that doesn't have one. Runs every hour. */
export async function addTaxBills(base: Omit<AccountContext, 'actor'>): Promise<void> {
  const season = billSeason(base.now.toISOString().slice(0, 10));
  if (season === null || base.settings.isDemo) return;
  const properties = await propertiesWithoutBill(base.db, season);
  const homes = await homesOf(base.counties, properties);
  const failures: unknown[] = [];
  for (const [i, property] of properties.entries()) {
    const actor = { userId: property.userId, agentName: YPUF_NAME, canWrite: true };
    try {
      await execute({ ...base, actor }, 'create_bill', {
        propertyId: property.propertyId,
        title: TAX_BILL_TITLE,
        category: 'taxes',
        dueOn: season.dueOn,
        estimate: estimateTax(property, homes[i] ?? null),
      });
      await rememberYear(base, season.taxYear, property);
    } catch (error) {
      failures.push(error);
    }
  }
  if (failures.length > 0) throw new AggregateError(failures, 'Some property tax bills were not added');
}
