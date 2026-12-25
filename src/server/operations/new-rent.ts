import { z } from 'zod';
import type { BillChange } from '../../shared/bill-changes.ts';
import type { Building } from '../../shared/buildings.ts';
import { MS_PER_DAY } from '../../shared/dates.ts';
import { fromCents, toCents } from '../../shared/money.ts';
import type { PropertyKind } from '../../shared/records.ts';
import { type NearbyRents, type RentAdvice, rangeOf, type SimilarHome } from '../../shared/rents.ts';
import type { ClusterContext } from '../context.ts';
import { AppError, notFound } from '../errors.ts';
import { governmentRent } from '../government-rents.ts';
import { clusterChange, clusterRead } from '../operation.ts';
import { type RentQuestion, readComparables, rentCastType } from '../rentcast.ts';
import { compareBills } from './compare-bills.ts';
import { date, id } from './fields.ts';
import { dayFor, leaseClusterOf } from './leases.ts';

/** RentCast's billing month starts on the day somebody signed up, so no 31 days in a row may have too many. */
const WINDOW_DAYS = 31;
/** One person can't use up what everyone shares. */
const MOST_FOR_ONE = 15;
/** Rents don't move much in a month. */
const FRESH_FOR_DAYS = 30;

interface RentalRow {
  leaseId: string;
  propertyId: string;
  unitId: string | null;
  unitCount: number;
  endsOn: string | null;
  street: string;
  city: string;
  state: string;
  zip: string;
  kind: PropertyKind;
  building: Building | null;
  bedrooms: number | null;
  bathrooms: number | null;
  squareFeet: number | null;
  lookedUpAt: string | null;
  questionJson: string | null;
  homesJson: string | null;
}

/** The rooms and the size are the unit's own when the lease is for one. */
const SELECT_RENTAL = `
  SELECT l.id AS leaseId, l.property_id AS propertyId, l.unit_id AS unitId, l.ends_on AS endsOn,
         (SELECT count(*) FROM units WHERE property_id = p.id) AS unitCount,
         p.street, p.city, p.state, p.zip, p.kind, p.building,
         CASE WHEN u.id IS NULL THEN p.bedrooms ELSE u.bedrooms END AS bedrooms,
         CASE WHEN u.id IS NULL THEN p.bathrooms ELSE u.bathrooms END AS bathrooms,
         CASE WHEN u.id IS NULL THEN p.square_feet ELSE u.square_feet END AS squareFeet,
         r.looked_up_at AS lookedUpAt, r.question_json AS questionJson, r.homes_json AS homesJson
  FROM leases l JOIN properties p ON p.id = l.property_id LEFT JOIN units u ON u.id = l.unit_id
    LEFT JOIN rent_lookups r ON r.property_id = p.id AND COALESCE(r.unit_id, '') = COALESCE(l.unit_id, '')
  WHERE l.id = ? AND l.cluster_id = ?`;

async function findRental({ db, clusterId }: ClusterContext, leaseId: string): Promise<RentalRow> {
  const row = await db.prepare(SELECT_RENTAL).bind(leaseId, clusterId).first<RentalRow>();
  if (!row) throw notFound('lease');
  return row;
}

interface Term {
  startsOn: string;
  rentCents: number;
}

/** This lease and the ones it renews, newest first. */
async function termsOf({ db, clusterId }: ClusterContext, leaseId: string): Promise<Term[]> {
  const { results } = await db
    .prepare(
      `WITH RECURSIVE chain (id, starts_on, rent_cents, renews_id, place) AS (
         SELECT id, starts_on, rent_cents, renews_id, 0 FROM leases WHERE id = ?1 AND cluster_id = ?2
         UNION ALL
         SELECT l.id, l.starts_on, l.rent_cents, l.renews_id, place + 1
         FROM leases l JOIN chain ON l.id = chain.renews_id WHERE place < 100
       ) SELECT starts_on AS startsOn, rent_cents AS rentCents FROM chain ORDER BY place`,
    )
    .bind(leaseId, clusterId)
    .all<Term>();
  return results;
}

function nearbyOf({ lookedUpAt, homesJson, bedrooms }: RentalRow): NearbyRents | null {
  if (lookedUpAt === null || homesJson === null) return null;
  const homes = JSON.parse(homesJson) as SimilarHome[];
  return { lookedUpOn: lookedUpAt.slice(0, 10), homes, range: rangeOf(homes, bedrooms) };
}

/** Bills for the whole building count for each unit by the same part. */
const upPerMonth = (changes: BillChange[], unitCount: number): string =>
  fromCents(
    Math.round(changes.reduce((sum, { perYear }) => sum + toCents(perYear), 0) / 12 / Math.max(1, unitCount)),
  );

const windowStart = (now: Date): string => new Date(now.getTime() - WINDOW_DAYS * MS_PER_DAY).toISOString();

/** ?1 is since when, ?2 the person, and ?3 the most for everyone together. */
const HAS_LOOKUPS_LEFT = `(SELECT count(*) FROM rent_requests WHERE asked_at > ?1) < ?3
  AND (SELECT count(*) FROM rent_requests WHERE asked_at > ?1 AND user_id = ?2) < ${MOST_FOR_ONE}`;

function hasLookupsLeft({ db, now, actor, settings }: ClusterContext): Promise<number | null> {
  return db
    .prepare(`SELECT ${HAS_LOOKUPS_LEFT} AS isLeft`)
    .bind(windowStart(now), actor.userId, settings.rentLookupsPerMonth)
    .first<number>('isLeft');
}

/** Null for a place that nobody lives in by the year. */
function questionAbout(rental: RentalRow): RentQuestion | null {
  const { street, city, state, zip, bedrooms, bathrooms, squareFeet, building, kind } = rental;
  const type = rentCastType(building, kind);
  if (type === null) return null;
  return { street, city, state, zip, type, bedrooms, bathrooms, squareFeet };
}

/** Asked lately, and nobody corrected the rental since. */
const isFresh = ({ lookedUpAt, questionJson }: RentalRow, question: RentQuestion, now: Date): boolean =>
  lookedUpAt !== null &&
  questionJson === JSON.stringify(question) &&
  now.getTime() - Date.parse(lookedUpAt) < FRESH_FOR_DAYS * MS_PER_DAY;

async function lookupState(ctx: ClusterContext, rental: RentalRow): Promise<RentAdvice['lookup']> {
  const question = questionAbout(rental);
  if (!ctx.askRents || question === null) return 'off';
  if (isFresh(rental, question, ctx.now)) return 'recent';
  return (await hasLookupsLeft(ctx)) ? 'ready' : 'used_up';
}

/** In one statement, so that many at once can't get past the limit. */
async function takeOne({ db, now, actor, settings }: ClusterContext): Promise<void> {
  const [, taken] = await db.batch([
    db.prepare('DELETE FROM rent_requests WHERE asked_at <= ?').bind(windowStart(now)),
    db
      .prepare(
        `INSERT INTO rent_requests (id, user_id, asked_at) SELECT ?4, ?2, ?5 WHERE ${HAS_LOOKUPS_LEFT}`,
      )
      .bind(
        windowStart(now),
        actor.userId,
        settings.rentLookupsPerMonth,
        crypto.randomUUID(),
        now.toISOString(),
      ),
  ]);
  if (!taken?.meta.changes) {
    throw new AppError(
      'limit_reached',
      'ypuf can’t look up any more rents for now. Try again in a few weeks.',
    );
  }
}

async function askAbout(
  ctx: ClusterContext,
  rental: RentalRow,
): Promise<{ question: RentQuestion; homes: SimilarHome[] }> {
  const { askRents } = ctx;
  if (!askRents) throw new AppError('unavailable', 'This ypuf isn’t set up to look up rents.');
  const question = questionAbout(rental);
  if (question === null) throw new AppError('invalid_input', 'ypuf only looks up rents for homes.');
  if (isFresh(rental, question, ctx.now)) {
    throw new AppError('conflict', 'ypuf looked this up in the last 30 days. Rents don’t move that fast.');
  }
  await takeOne(ctx);
  try {
    const answer = await askRents(question);
    const today = ctx.now.toISOString().slice(0, 10);
    return { question, homes: readComparables(answer, question.street, today) };
  } catch (error) {
    console.error('RentCast could not be asked', error);
    throw new AppError('unavailable', 'RentCast isn’t answering right now. Try again later.');
  }
}

export const newRentOperations = [
  clusterRead({
    name: 'compare_rent',
    description:
      'What to think about before a new rent. That is what similar homes nearby ask and how long they stay listed, the government’s fair market rent for the ZIP code, since when the rent has been the same, and how much repeating bills went up. The nearby rents are what owners asked, not what tenants signed for, and only a person can look up new ones. A raise is worth less than one empty month for a long time, so say that, too. The owner picks the number.',
    input: z.strictObject({
      leaseId: id,
      today: date.optional().describe("The person's own date. Leave out to use UTC."),
    }),
    role: 'viewer',
    findCluster: (db, input) => leaseClusterOf(db, input.leaseId),
    async read(ctx, { leaseId, today }): Promise<RentAdvice> {
      const rental = await findRental(ctx, leaseId);
      const { propertyId, unitCount, endsOn, zip, bedrooms } = rental;
      const [terms, { changes }, lookup, area] = await Promise.all([
        termsOf(ctx, leaseId),
        compareBills(ctx, propertyId, dayFor(ctx, today)),
        lookupState(ctx, rental),
        bedrooms === null ? null : ctx.readGovernmentRents(zip),
      ]);
      const [now] = terms;
      if (!now) throw notFound('lease');
      const before = terms.findIndex(({ rentCents }) => rentCents !== now.rentCents);
      const first = terms.at(before === -1 ? -1 : before - 1) ?? now;
      const old = terms[before];
      return {
        leaseId,
        rent: fromCents(now.rentCents),
        since: first.startsOn,
        lastRaise: old ? { on: first.startsOn, before: fromCents(old.rentCents) } : null,
        endsOn,
        bedrooms,
        billChanges: changes,
        billsUpPerMonth: upPerMonth(changes, unitCount),
        government: bedrooms === null ? null : governmentRent(area, zip, bedrooms),
        nearby: nearbyOf(rental),
        lookup,
      };
    },
  }),

  clusterChange({
    name: 'look_up_rents',
    description:
      'Ask RentCast what similar homes near a rental ask for. It gets the address, the kind of home, the rooms, and the size, and nobody’s name.',
    input: z.strictObject({ leaseId: id }),
    role: 'manager',
    findCluster: (db, input) => leaseClusterOf(db, input.leaseId),
    access: 'person',
    async change(ctx, { leaseId }) {
      const rental = await findRental(ctx, leaseId);
      const { question, homes } = await askAbout(ctx, rental);
      return {
        statements: [
          ctx.db
            .prepare(
              `INSERT INTO rent_lookups (cluster_id, property_id, unit_id, looked_up_at, question_json, homes_json)
               VALUES (?, ?, ?, ?, ?, ?)
               ON CONFLICT (property_id, COALESCE(unit_id, ''))
               DO UPDATE SET looked_up_at = excluded.looked_up_at, question_json = excluded.question_json,
                 homes_json = excluded.homes_json`,
            )
            .bind(
              ctx.clusterId,
              rental.propertyId,
              rental.unitId,
              ctx.now.toISOString(),
              JSON.stringify(question),
              JSON.stringify(homes),
            ),
        ],
        refused: notFound('property'),
        summary: null,
        targetId: leaseId,
        result: { found: homes.length },
      };
    },
  }),
];
