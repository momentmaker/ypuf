import { daysAfter } from '../../shared/dates.ts';
import { weekday } from '../../shared/format.ts';
import type { Outside } from '../../shared/outside.ts';
import type { AccountContext } from '../context.ts';
import { type AtProperty, MINE } from './needs.ts';

interface OutsideRow {
  propertyId: string;
  kind: Outside['kind'];
  /** Whoever comes. For moving and bins, whether it's the first of the two things it could be. */
  who: string | null;
  arrival: string | null;
  isFirst: number;
}

/** `today` is the person's own date. */
export const outsideStatement = (ctx: AccountContext, today: string): D1PreparedStatement =>
  ctx.db
    .prepare(
      `SELECT r.property_id AS propertyId, 'visit' AS kind, v.name AS who, r.arrival, 0 AS isFirst
       FROM repairs r LEFT JOIN vendors v ON v.id = r.vendor_id
       WHERE r.cluster_id IN (${MINE}) AND r.scheduled_on = ?2 AND r.done_on IS NULL
       UNION
       SELECT property_id, 'sign', NULL, NULL, 0 FROM listings
       WHERE cluster_id IN (${MINE}) AND (status = 'posted' OR is_open = 1)
       UNION
       SELECT property_id, 'moving', NULL, NULL, starts_on = ?2 FROM leases
       WHERE cluster_id IN (${MINE}) AND ((starts_on = ?2 AND renews_id IS NULL) OR moved_out_on = ?2)
       UNION
       SELECT property_id, 'bins', NULL, NULL, trash_day = ?3 FROM stickers
       WHERE cluster_id IN (${MINE}) AND trash_day IN (?3, ?4)`,
    )
    .bind(ctx.actor.userId, today, weekday(today), weekday(daysAfter(today, 1)));

const DETAILS: Record<Outside['kind'], (row: OutsideRow) => Outside> = {
  visit: ({ who, arrival }) => ({ kind: 'visit', who, arrival }),
  sign: () => ({ kind: 'sign' }),
  moving: ({ isFirst }) => ({ kind: 'moving', isIn: isFirst === 1 }),
  bins: ({ isFirst }) => ({ kind: 'bins', isToday: isFirst === 1 }),
};

export const readOutside = (rows: unknown[]): AtProperty<{ outside: Outside }>[] =>
  (rows as OutsideRow[]).map((row) => ({ propertyId: row.propertyId, outside: DETAILS[row.kind](row) }));
