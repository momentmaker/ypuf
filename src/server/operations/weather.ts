import { z } from 'zod';
import { MS_PER_DAY } from '../../shared/dates.ts';
import { freezeWarning } from '../../shared/letters.ts';
import type { Freeze, LocalWeather, ToWarn } from '../../shared/weather.ts';
import type { AccountContext, ClusterContext } from '../context.ts';
import { accountRead } from '../operation.ts';
import { areaOf } from '../weather/areas.ts';
import { lastWeather, weatherIn } from '../weather/service.ts';
import { placeOf, senderOf, tenantsOf } from './leases.ts';
import { MINE } from './needs.ts';

/** A forecast moves a little from hour to hour. A warning this much earlier is still about the same freeze. */
const SAME_FREEZE_MS = 4 * MS_PER_DAY;

interface PropertyRow {
  id: string;
  zip: string;
}

interface LeaseRow {
  leaseId: string;
  propertyId: string;
  street: string;
  nickname: string | null;
  unit: string | null;
  tenantsJson: string;
  waterShutoff: string | null;
  emergencyPhone: string | null;
  toldAt: string | null;
}

/** The sticker inside the home of a lease. One for the whole building when the unit has none. */
export const STICKER_FOR = (lease: string) => `
  SELECT id FROM stickers WHERE property_id = ${lease}.property_id
    AND (unit_id IS ${lease}.unit_id OR unit_id IS NULL)
  ORDER BY unit_id IS NULL LIMIT 1`;

const sinceFor = ({ from }: Freeze) => new Date(Date.parse(from) - SAME_FREEZE_MS).toISOString();

/** Everyone who lives at these properties now, and whether they know. */
async function tenantsAt(ctx: AccountContext, propertyIds: string[], freeze: Freeze): Promise<ToWarn[]> {
  const { results } = await ctx.db
    .prepare(
      `SELECT l.id AS leaseId, l.property_id AS propertyId, p.street, p.nickname, u.name AS unit,
              l.tenants_json AS tenantsJson, s.water_shutoff AS waterShutoff, s.emergency_phone AS emergencyPhone,
              (SELECT max(sent_at) FROM messages m
               WHERE m.lease_id = l.id AND m.about_freeze IS NOT NULL AND m.sent_at > ?3) AS toldAt
       FROM leases l JOIN properties p ON p.id = l.property_id LEFT JOIN units u ON u.id = l.unit_id
       LEFT JOIN stickers s ON s.id = (${STICKER_FOR('l')})
       WHERE l.cluster_id IN (${MINE}) AND l.property_id IN (SELECT value FROM json_each(?2))
         AND l.moved_out_on IS NULL AND l.starts_on <= substr(?4, 1, 10)
         AND NOT EXISTS (SELECT 1 FROM leases next WHERE next.renews_id = l.id AND next.starts_on <= substr(?4, 1, 10))
       ORDER BY p.created_at, p.rowid, u.position, l.rowid`,
    )
    .bind(ctx.actor.userId, JSON.stringify(propertyIds), sinceFor(freeze), freeze.until)
    .all<LeaseRow>();
  const sender = await senderOf(ctx);
  return results.map(({ leaseId, propertyId, toldAt, waterShutoff, emergencyPhone, ...row }) => {
    const [tenants, place] = [tenantsOf(row), placeOf(row)];
    return {
      leaseId,
      propertyId,
      place,
      tenants: tenants.map(({ name, email, phone }) => ({ name, email, phone })),
      letter: freezeWarning({ lease: { tenants, place }, sender }, { freeze, waterShutoff, emergencyPhone }),
      toldAt,
    };
  });
}

/** The hard freeze coming to a property, from the last forecast. */
export async function freezeAt(ctx: ClusterContext, propertyId: string): Promise<Freeze | null> {
  const zip = await ctx.db
    .prepare('SELECT zip FROM properties WHERE id = ? AND cluster_id = ?')
    .bind(propertyId, ctx.clusterId)
    .first<string>('zip');
  const [weather] = zip === null ? [] : await lastWeather(ctx, [areaOf(zip)]);
  return weather?.freeze ?? null;
}

export async function wasWarned({ db }: ClusterContext, leaseId: string, freeze: Freeze): Promise<boolean> {
  const row = await db
    .prepare('SELECT 1 FROM messages WHERE lease_id = ? AND about_freeze IS NOT NULL AND sent_at > ?')
    .bind(leaseId, sinceFor(freeze))
    .first();
  return row !== null;
}

export const weatherOperation = accountRead({
  name: 'get_weather',
  description:
    'The weather at the rentals now, and whether a hard freeze is coming in the next three days. A hard freeze is four hours or more at 28 °F or less, which bursts pipes in Texas. When one is, it also lists who lives there, their phone numbers and email addresses, and who was already told. To tell them, write draft_usual_message about the freeze for each lease, and then send_message or text_message. From the National Weather Service. Rentals without a forecast are left out.',
  input: z.strictObject({}),
  async read(ctx): Promise<LocalWeather[]> {
    const { results } = await ctx.db
      .prepare(`SELECT id, zip FROM properties WHERE cluster_id IN (${MINE}) ORDER BY created_at, rowid`)
      .bind(ctx.actor.userId)
      .all<PropertyRow>();
    const byArea = Map.groupBy(results, ({ zip }) => areaOf(zip));
    const areas = await weatherIn(ctx, [...byArea.keys()]);
    return Promise.all(
      areas.map(async ({ area, ...weather }) => {
        const propertyIds = (byArea.get(area) ?? []).map(({ id }) => id);
        const tenants = weather.freeze ? await tenantsAt(ctx, propertyIds, weather.freeze) : [];
        return { propertyIds, ...weather, tenants };
      }),
    );
  },
});
