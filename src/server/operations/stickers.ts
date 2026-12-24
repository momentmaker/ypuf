import { z } from 'zod';
import { unitWords } from '../../shared/buildings.ts';
import type { Sticker } from '../../shared/repairs.ts';
import type { ClusterContext } from '../context.ts';
import { AppError, notFound } from '../errors.ts';
import { clusterChange, clusterRead } from '../operation.ts';
import { newToken } from '../sticker.ts';
import { id, line, paragraph } from './fields.ts';
import { propertyLabel } from './properties.ts';
import { assignments, clusterOf, insertValues, type Row, withoutUndefined } from './sql.ts';
import { requireUnit } from './units.ts';

const howTo = (what: string, example: string) =>
  line(300)
    .nullable()
    .optional()
    .describe(`Where the ${what} is and how to turn it off, such as "${example}"`);

const shutoffFields = {
  waterShutoff: howTo(
    'water shutoff',
    'Under the kitchen sink, back left. Turn the red handle clockwise until it stops.',
  ),
  breaker: howTo('breaker box', 'In the garage, gray door by the water heater'),
  gasShutoff: howTo('gas shutoff', 'At the meter on the east wall. Quarter turn with a wrench.'),
  emergencyPhone: line(40).nullable().optional().describe('Who to call at any hour'),
  emergencyNotes: paragraph.nullable().optional().describe('Anything else to know in an emergency'),
};

type ShutoffFields = { [Name in keyof typeof shutoffFields]?: string | null | undefined };

type StickerRow = Omit<Sticker, 'url' | 'isOn'> & {
  token: string;
  isOn: number;
  street: string;
  city: string;
};

const SELECT_STICKER = `
  SELECT s.id, s.cluster_id AS clusterId, s.property_id AS propertyId, s.unit_id AS unitId, u.name AS unit, s.token,
         s.is_on AS isOn, s.water_shutoff AS waterShutoff, s.breaker, s.gas_shutoff AS gasShutoff,
         s.emergency_phone AS emergencyPhone, s.emergency_notes AS emergencyNotes,
         s.created_at AS createdAt, s.updated_at AS updatedAt, p.street, p.city
  FROM stickers s JOIN properties p ON p.id = s.property_id LEFT JOIN units u ON u.id = s.unit_id`;

function present(ctx: ClusterContext, { token, isOn, street: _, city: __, ...row }: StickerRow): Sticker {
  return { ...row, url: new URL(`/unit/${token}`, ctx.settings.appUrl).toString(), isOn: isOn === 1 };
}

const placeOf = ({ unit, ...property }: Pick<StickerRow, 'unit' | 'street' | 'city'>) =>
  unit === null ? propertyLabel(property) : `${unitWords(unit)}, ${propertyLabel(property)}`;

async function findSticker(ctx: ClusterContext, stickerId: string): Promise<StickerRow> {
  const row = await ctx.db
    .prepare(`${SELECT_STICKER} WHERE s.id = ? AND s.cluster_id = ?`)
    .bind(stickerId, ctx.clusterId)
    .first<StickerRow>();
  if (!row) throw notFound('sticker');
  return row;
}

/** The property a sticker is at. */
export function stickerPlace(ctx: ClusterContext, stickerId: string): Promise<string | null> {
  return ctx.db
    .prepare('SELECT property_id FROM stickers WHERE id = ? AND cluster_id = ?')
    .bind(stickerId, ctx.clusterId)
    .first<string>('property_id');
}

function toColumns(fields: ShutoffFields): Row {
  return withoutUndefined({
    water_shutoff: fields.waterShutoff,
    breaker: fields.breaker,
    gas_shutoff: fields.gasShutoff,
    emergency_phone: fields.emergencyPhone,
    emergency_notes: fields.emergencyNotes,
  });
}

/** Which place the sticker is for, or why there can't be one. */
async function placeFor(ctx: ClusterContext, propertyId: string, unitId: string | null): Promise<string> {
  const place = await ctx.db
    .prepare(
      `SELECT p.street, p.city, (SELECT name FROM units WHERE id = ?2) AS unit,
              EXISTS (SELECT 1 FROM units WHERE property_id = p.id) AS hasUnits,
              EXISTS (SELECT 1 FROM stickers WHERE property_id = p.id AND unit_id IS ?2) AS hasSticker
       FROM properties p WHERE p.id = ?1`,
    )
    .bind(propertyId, unitId)
    .first<{ street: string; city: string; unit: string | null; hasUnits: number; hasSticker: number }>();
  if (!place) throw notFound('property');
  if (place.hasUnits && unitId === null) {
    throw new AppError('invalid_input', 'Say which unit it is for. Each unit gets its own sticker.');
  }
  if (place.hasSticker)
    throw new AppError('conflict', 'There is a sticker for this already. Change that one instead.');
  return placeOf(place);
}

export const stickerOperations = [
  clusterRead({
    name: 'list_stickers',
    description:
      'List the stickers inside the rentals. Whoever scans one sees how to turn off the water, and can report a repair with photos, without signing in. The url is what the code opens. The person prints it on the website.',
    input: z.strictObject({ clusterId: id, propertyId: id.optional() }),
    role: 'viewer',
    findCluster: async (_db, input) => input.clusterId,
    async read(ctx, { propertyId }): Promise<Sticker[]> {
      const { results } = await ctx.db
        .prepare(
          `${SELECT_STICKER} WHERE s.cluster_id = ?1 AND (?2 IS NULL OR s.property_id = ?2)
           ORDER BY p.created_at, p.rowid, u.position, s.rowid`,
        )
        .bind(ctx.clusterId, propertyId ?? null)
        .all<StickerRow>();
      return results.map((row) => present(ctx, row));
    },
  }),

  clusterChange({
    name: 'create_sticker',
    description:
      'Make the sticker for a rental: one for each unit, or one for a home without units. Everything written here can be read by anyone who scans it, so leave out names, codes, and alarm numbers.',
    input: z.strictObject({
      propertyId: id,
      unitId: id.nullable().optional().describe('Which unit. Leave out for a home without units.'),
      ...shutoffFields,
    }),
    role: 'manager',
    findCluster: (db, input) => clusterOf(db, 'properties', input.propertyId),
    access: 'write',
    async change(ctx, { propertyId, unitId = null, ...fields }) {
      await requireUnit(ctx, propertyId, unitId);
      const place = await placeFor(ctx, propertyId, unitId);
      const stickerId = crypto.randomUUID();
      const createdAt = ctx.now.toISOString();
      const row = insertValues({
        id: stickerId,
        cluster_id: ctx.clusterId,
        property_id: propertyId,
        unit_id: unitId,
        token: newToken(),
        ...toColumns(fields),
        created_at: createdAt,
        updated_at: createdAt,
      });
      return {
        statements: [
          ctx.db
            .prepare(`INSERT INTO stickers (${row.columns}) VALUES (${row.placeholders})`)
            .bind(...row.values),
        ],
        refused: notFound('property'),
        summary: `Add the sticker for ${place}`,
        targetId: stickerId,
        result: { id: stickerId },
      };
    },
  }),

  clusterChange({
    name: 'update_sticker',
    description:
      'Change what a sticker says, or turn it off and on. A printed one shows the new words when it is scanned. Send only the fields to change. Null clears one.',
    input: z.strictObject({
      stickerId: id,
      ...shutoffFields,
      isOn: z
        .boolean()
        .optional()
        .describe('False: scanning it shows nothing, and nobody can report with it'),
    }),
    role: 'manager',
    findCluster: (db, input) => clusterOf(db, 'stickers', input.stickerId),
    access: 'write',
    async change(ctx, { stickerId, isOn, ...fields }) {
      const { set, values } = assignments({
        ...toColumns(fields),
        ...(isOn === undefined ? {} : { is_on: Number(isOn) }),
      });
      const before = await findSticker(ctx, stickerId);
      return {
        statements: [
          ctx.db
            .prepare(`UPDATE stickers SET ${set}, updated_at = ? WHERE id = ? AND cluster_id = ?`)
            .bind(...values, ctx.now.toISOString(), stickerId, ctx.clusterId),
        ],
        refused: notFound('sticker'),
        summary: `Edit the sticker for ${placeOf(before)}`,
        targetId: stickerId,
        before: present(ctx, before),
        result: { id: stickerId },
      };
    },
  }),

  clusterChange({
    name: 'replace_sticker',
    description:
      'Give a sticker a new code. The printed one stops working for good, so the person has to print and put up the new one. For when the old code got around.',
    input: z.strictObject({ stickerId: id }),
    role: 'manager',
    findCluster: (db, input) => clusterOf(db, 'stickers', input.stickerId),
    access: 'approval',
    async change(ctx, { stickerId }) {
      const before = await findSticker(ctx, stickerId);
      return {
        statements: [
          ctx.db
            .prepare(
              'UPDATE stickers SET token = ?, is_on = 1, updated_at = ? WHERE id = ? AND cluster_id = ?',
            )
            .bind(newToken(), ctx.now.toISOString(), stickerId, ctx.clusterId),
        ],
        refused: notFound('sticker'),
        summary: `Replace the sticker for ${placeOf(before)}`,
        targetId: stickerId,
        result: { id: stickerId },
      };
    },
  }),
];
