import { z } from 'zod';
import { unitWords } from '../../shared/buildings.ts';
import { daysAfter } from '../../shared/dates.ts';
import {
  EQUIPMENT_KIND_IDS,
  type Equipment,
  equipmentName,
  MADE_ON,
  mustBeReplaced,
  thingsFor,
  WARRANTY_NOTICE_DAYS,
} from '../../shared/equipment.ts';
import type { Repair } from '../../shared/repairs.ts';
import type { ClusterContext } from '../context.ts';
import { notFound } from '../errors.ts';
import { sweepDeletedFiles } from '../files.ts';
import { clusterChange, clusterRead } from '../operation.ts';
import { date, id, line, paragraph } from './fields.ts';
import { MINE, type NeedSource } from './needs.ts';
import { assignments, clusterOf, insertValues, type Row, withoutUndefined } from './sql.ts';
import { requireUnit } from './units.ts';

const kind = z.enum(EQUIPMENT_KIND_IDS).describe('other, with a name, for anything that isn’t in the list');

const optionalFields = {
  unitId: id
    .nullable()
    .optional()
    .describe('Which unit, from the units of the property. Leave out for the whole place'),
  name: line(80).nullable().optional().describe('The owner’s own word for it, such as "Garage fridge"'),
  brand: line(100).nullable().optional(),
  model: line(100).nullable().optional().describe('The model number, as on the label'),
  serial: line(100).nullable().optional().describe('The serial number, as on the label'),
  madeOn: z
    .string()
    .regex(MADE_ON, 'Use a year such as "2014", or a month such as "2014-06"')
    .nullable()
    .optional()
    .describe('When it was made: "2014", or "2014-06" when the month is known'),
  installedOn: date.nullable().optional().describe('The day it was put in'),
  warrantyUntil: date.nullable().optional().describe('The last day of its warranty'),
  notes: paragraph.nullable().optional(),
  photoId: id
    .nullable()
    .optional()
    .describe('A photo of its label, from create_upload with the same propertyId'),
};

type Fields = {
  [Name in keyof typeof optionalFields]?: z.output<(typeof optionalFields)[Name]>;
} & { kind?: Equipment['kind'] | undefined; isWarrantySeen?: true | undefined };

type EquipmentRow = Omit<Equipment, 'isWarrantySeen'> & { isWarrantySeen: number };

const SELECT_EQUIPMENT = `
  SELECT q.id, q.cluster_id AS clusterId, q.property_id AS propertyId, q.unit_id AS unitId, u.name AS unit, q.kind,
         q.name, q.brand, q.model, q.serial, q.made_on AS madeOn, q.installed_on AS installedOn,
         q.warranty_until AS warrantyUntil, q.is_warranty_seen AS isWarrantySeen, q.notes, q.photo_id AS photoId,
         q.created_at AS createdAt, q.updated_at AS updatedAt
  FROM equipment q LEFT JOIN units u ON u.id = q.unit_id`;

const present = ({ isWarrantySeen, ...row }: EquipmentRow): Equipment => ({
  ...row,
  isWarrantySeen: isWarrantySeen === 1,
});

function toColumns(fields: Fields): Row {
  return withoutUndefined({
    kind: fields.kind,
    unit_id: fields.unitId,
    name: fields.name,
    brand: fields.brand,
    model: fields.model,
    serial: fields.serial,
    made_on: fields.madeOn,
    installed_on: fields.installedOn,
    warranty_until: fields.warrantyUntil,
    is_warranty_seen: fields.isWarrantySeen ? 1 : undefined,
    notes: fields.notes,
    photo_id: fields.photoId,
  });
}

async function find(ctx: ClusterContext, equipmentId: string): Promise<Equipment> {
  const row = await ctx.db
    .prepare(`${SELECT_EQUIPMENT} WHERE q.id = ? AND q.cluster_id = ?`)
    .bind(equipmentId, ctx.clusterId)
    .first<EquipmentRow>();
  if (!row) throw notFound('thing');
  return present(row);
}

async function listFor(ctx: ClusterContext, propertyId: string | null): Promise<Equipment[]> {
  const { results } = await ctx.db
    .prepare(
      `${SELECT_EQUIPMENT} JOIN properties p ON p.id = q.property_id
       WHERE q.cluster_id = ?1 AND (?2 IS NULL OR q.property_id = ?2)
       ORDER BY p.created_at, p.rowid, u.position, q.created_at, q.rowid`,
    )
    .bind(ctx.clusterId, propertyId)
    .all<EquipmentRow>();
  return results.map(present);
}

/** What a repair is about, for whoever fixes it, and to see whether it's under warranty. */
export async function thingsOf(ctx: ClusterContext, repair: Repair): Promise<Equipment[]> {
  return thingsFor(repair, await listFor(ctx, repair.propertyId));
}

async function requirePhoto(
  ctx: ClusterContext,
  propertyId: string,
  photoId: string | null | undefined,
): Promise<void> {
  if (!photoId) return;
  const photo = await ctx.db
    .prepare(`SELECT 1 FROM files WHERE id = ? AND cluster_id = ? AND property_id = ? AND kind = 'photo'`)
    .bind(photoId, ctx.clusterId, propertyId)
    .first();
  if (!photo) throw notFound('photo');
}

/** Unless something else shows it, such as a listing. */
const deleteUnusedPhoto = (ctx: ClusterContext, photoId: string | null): D1PreparedStatement =>
  ctx.db
    .prepare(
      `DELETE FROM files WHERE id = ?1 AND cluster_id = ?2 AND kind = 'photo' AND repair_id IS NULL AND lease_id IS NULL
         AND NOT EXISTS (SELECT 1 FROM equipment WHERE photo_id = ?1)
         AND NOT EXISTS (SELECT 1 FROM listing_photos WHERE file_id = ?1)`,
    )
    .bind(photoId, ctx.clusterId);

type NeedRow = Pick<
  Equipment,
  'id' | 'propertyId' | 'kind' | 'name' | 'unit' | 'madeOn' | 'installedOn' | 'warrantyUntil'
> & { isWarrantySeen: number };

/** A warranty that is about to end, and smoke alarms that are too old. */
export const equipmentNeeds: NeedSource = {
  statement: (ctx, today) =>
    ctx.db
      .prepare(
        `SELECT q.id, q.property_id AS propertyId, q.kind, q.name, u.name AS unit, q.made_on AS madeOn,
                q.installed_on AS installedOn, q.warranty_until AS warrantyUntil, q.is_warranty_seen AS isWarrantySeen
         FROM equipment q LEFT JOIN units u ON u.id = q.unit_id
         WHERE q.cluster_id IN (${MINE})
           AND (q.kind = 'smoke_alarm' OR (q.warranty_until BETWEEN ?2 AND ?3 AND q.is_warranty_seen = 0))`,
      )
      .bind(ctx.actor.userId, today, daysAfter(today, WARRANTY_NOTICE_DAYS)),
  read: (rows, today) =>
    (rows as NeedRow[]).flatMap((row) => {
      const { id: equipmentId, propertyId, unit, warrantyUntil } = row;
      const what = equipmentName(row) + (unit === null ? '' : `, ${unitWords(unit)}`);
      const need = (title: string, due: string | null) => ({
        kind: 'equipment' as const,
        id: `${equipmentId} ${title}`,
        recordId: propertyId,
        propertyId,
        title: `${what}: ${title}`,
        amount: null,
        due,
        since: null,
      });
      const isEnding =
        row.isWarrantySeen === 0 &&
        warrantyUntil !== null &&
        warrantyUntil >= today &&
        warrantyUntil <= daysAfter(today, WARRANTY_NOTICE_DAYS);
      return [
        ...(mustBeReplaced(row, today) ? [need('time for a new one', null)] : []),
        ...(isEnding ? [need('the warranty ends', warrantyUntil)] : []),
      ];
    }),
};

export const equipmentOperations = [
  clusterRead({
    name: 'list_equipment',
    description:
      'The house book: what is in each rental, how old it is, and until when it is under warranty. That is the water heater, AC, appliances, and so on, with brand, model, and serial number. Look here before anyone pays for a repair, and give the model number to whoever comes.',
    input: z.strictObject({ clusterId: id, propertyId: id.optional() }),
    role: 'viewer',
    findCluster: async (_db, input) => input.clusterId,
    read: (ctx, { propertyId }) => listFor(ctx, propertyId ?? null),
  }),

  clusterChange({
    name: 'create_equipment',
    description:
      'Add something to the house book. Only write down what the label, a receipt, or the owner says.',
    input: z.strictObject({ propertyId: id, kind, ...optionalFields }),
    role: 'manager',
    findCluster: (db, input) => clusterOf(db, 'properties', input.propertyId),
    access: 'write',
    async change(ctx, { propertyId, ...fields }) {
      await requireUnit(ctx, propertyId, fields.unitId);
      await requirePhoto(ctx, propertyId, fields.photoId);
      const equipmentId = crypto.randomUUID();
      const createdAt = ctx.now.toISOString();
      const row = insertValues({
        id: equipmentId,
        cluster_id: ctx.clusterId,
        property_id: propertyId,
        ...toColumns(fields),
        created_at: createdAt,
        updated_at: createdAt,
      });
      return {
        statements: [
          ctx.db
            .prepare(`INSERT INTO equipment (${row.columns}) VALUES (${row.placeholders})`)
            .bind(...row.values),
        ],
        refused: notFound('property'),
        summary: `Add ${equipmentName({ kind: fields.kind, name: fields.name ?? null })} to the house book`,
        targetId: equipmentId,
        result: { id: equipmentId },
      };
    },
  }),

  clusterChange({
    name: 'update_equipment',
    description:
      'Change something in the house book. Send only the fields to change. Null clears an optional field.',
    input: z.strictObject({
      equipmentId: id,
      kind: kind.optional(),
      ...optionalFields,
      isWarrantySeen: z
        .literal(true)
        .optional()
        .describe(
          'Set when the owner knows that the warranty ends soon. It turns the light off at that house',
        ),
    }),
    role: 'manager',
    findCluster: (db, input) => clusterOf(db, 'equipment', input.equipmentId),
    access: 'write',
    async change(ctx, { equipmentId, ...fields }) {
      const before = await find(ctx, equipmentId);
      const { warrantyUntil, photoId } = fields;
      const isNews = warrantyUntil !== undefined && warrantyUntil !== before.warrantyUntil;
      const { set, values } = assignments({
        ...(isNews && { is_warranty_seen: 0 }),
        ...toColumns(fields),
      });
      // An agent has to ask before it deletes a file.
      const isPhotoReplaced =
        ctx.actor.agentName === null && photoId !== undefined && photoId !== before.photoId;
      await requireUnit(ctx, before.propertyId, fields.unitId);
      await requirePhoto(ctx, before.propertyId, fields.photoId);
      return {
        statements: [
          ctx.db
            .prepare(`UPDATE equipment SET ${set}, updated_at = ? WHERE id = ? AND cluster_id = ?`)
            .bind(...values, ctx.now.toISOString(), equipmentId, ctx.clusterId),
          ...(isPhotoReplaced ? [deleteUnusedPhoto(ctx, before.photoId)] : []),
        ],
        refused: notFound('thing'),
        summary: `Edit ${equipmentName(before)} in the house book`,
        targetId: equipmentId,
        before,
        afterwards: () => sweepDeletedFiles(ctx.db, ctx.files, ctx.now),
        result: { id: equipmentId },
      };
    },
  }),

  clusterChange({
    name: 'delete_equipment',
    description: 'Delete something from the house book, with the photo of its label.',
    input: z.strictObject({ equipmentId: id }),
    role: 'manager',
    findCluster: (db, input) => clusterOf(db, 'equipment', input.equipmentId),
    access: 'approval',
    async change(ctx, { equipmentId }) {
      const before = await find(ctx, equipmentId);
      return {
        statements: [
          ctx.db
            .prepare('DELETE FROM equipment WHERE id = ? AND cluster_id = ?')
            .bind(equipmentId, ctx.clusterId),
          deleteUnusedPhoto(ctx, before.photoId),
        ],
        refused: notFound('thing'),
        summary: `Delete ${equipmentName(before)} from the house book`,
        targetId: equipmentId,
        before,
        afterwards: () => sweepDeletedFiles(ctx.db, ctx.files, ctx.now),
        result: { deleted: true },
      };
    },
  }),
];
