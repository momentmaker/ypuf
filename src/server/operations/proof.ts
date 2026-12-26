import { z } from 'zod';
import { dayOf } from '../../shared/format.ts';
import { fromCents } from '../../shared/money.ts';
import { inEnglish } from '../../shared/own-papers.ts';
import type { PaperPhoto } from '../../shared/papers/paper.ts';
import {
  PROOF_CASES,
  type Proof,
  type ProofCase,
  type ProofFile,
  type ProofGap,
  type ProofRepair,
  type ProofRoom,
  proofGaps,
} from '../../shared/proof.ts';
import type { ConditionNote, Moment } from '../../shared/records.ts';
import type { RentEntryKind } from '../../shared/rent.ts';
import { rentHistory } from '../../shared/rent-history.ts';
import { HOME_TIME_ZONE } from '../../shared/report.ts';
import type { ClusterContext } from '../context.ts';
import { clusterRead } from '../operation.ts';
import { date, id } from './fields.ts';
import {
  dayFor,
  findLease,
  type LeaseRow,
  leaseClusterOf,
  type MessageRow,
  placeOf,
  presentMessage,
  SELECT_LEASE,
  SELECT_MESSAGE,
  tenantsOf,
  termsOf,
} from './leases.ts';
import { type NoticeRow, presentNotice, SELECT_NOTICE } from './notice-rows.ts';
import { factsAbout } from './papers.ts';

const MOST_RENEWALS = 50;

/** Every lease with these tenants, oldest first. A judge wants to see the whole time that they lived there. */
async function tenancyOf(ctx: ClusterContext, leaseId: string): Promise<LeaseRow[]> {
  const { results } = await ctx.db
    .prepare(
      `WITH RECURSIVE later (id, step) AS (
         SELECT ?1, 0
         UNION ALL
         SELECT l.id, step + 1 FROM later JOIN leases l ON l.renews_id = later.id WHERE step < ${MOST_RENEWALS}),
       tenancy (id, step) AS (
         SELECT id, 0 FROM (SELECT id FROM later ORDER BY step DESC LIMIT 1)
         UNION ALL
         SELECT l.renews_id, step + 1 FROM tenancy JOIN leases l ON l.id = tenancy.id
         WHERE l.renews_id IS NOT NULL AND step < ${MOST_RENEWALS})
       SELECT lease.* FROM tenancy JOIN (${SELECT_LEASE} WHERE l.cluster_id = ?2) lease ON lease.id = tenancy.id
       ORDER BY step DESC`,
    )
    .bind(leaseId, ctx.clusterId)
    .all<LeaseRow>();
  return results;
}

interface EntryRow {
  leaseId: string;
  kind: RentEntryKind;
  on: string;
  cents: number;
  note: string | null;
}

interface PhotoRow {
  id: string;
  moment: Moment;
  room: string;
  takenOn: string | null;
  createdAt: string;
}

const photoOf = ({ id: photoId, takenOn, createdAt }: PhotoRow): PaperPhoto => ({
  id: photoId,
  words:
    takenOn === null ? `Added ${inEnglish(dayOf(createdAt, HOME_TIME_ZONE))}` : `Taken ${inEnglish(takenOn)}`,
});

function roomsOf(notes: ConditionNote[], photos: PhotoRow[]): ProofRoom[] {
  const at = (room: string, moment: Moment) => ({
    note: notes.find((one) => one.room === room && one.moment === moment)?.note ?? null,
    photos: photos.filter((one) => one.room === room && one.moment === moment).map(photoOf),
  });
  return [...new Set([...notes, ...photos].map(({ room }) => room))].map((room) => ({
    room,
    in: at(room, 'in'),
    out: at(room, 'out'),
  }));
}

export async function gatherProof(ctx: ClusterContext, leaseId: string, today: string): Promise<Proof> {
  const asked = await findLease(ctx, leaseId);
  const tenancy = await tenancyOf(ctx, leaseId);
  const lease = tenancy.at(-1) ?? asked;
  const ids = JSON.stringify(tenancy.map((one) => one.id));
  const first = tenancy[0] ?? lease;
  const { landlords, owners, address } = await factsAbout(ctx, null, { leaseId }, today);
  const inTenancy = 'lease_id IN (SELECT value FROM json_each(?1))';
  const [entries, notices, messages, notes, photos, files, repairs] = await ctx.db.batch([
    ctx.db
      .prepare(
        `SELECT lease_id AS leaseId, kind, happened_on AS "on", amount_cents AS cents, note FROM rent_entries
         WHERE ${inTenancy} ORDER BY happened_on, rowid`,
      )
      .bind(ids),
    ctx.db.prepare(`${SELECT_NOTICE} WHERE n.${inTenancy} ORDER BY n.given_on DESC, n.rowid DESC`).bind(ids),
    ctx.db
      .prepare(`${SELECT_MESSAGE} WHERE ${inTenancy} AND sent_at IS NOT NULL ORDER BY sent_at, rowid`)
      .bind(ids),
    ctx.db
      .prepare(`SELECT moment, room, note FROM condition_notes WHERE ${inTenancy} ORDER BY rowid`)
      .bind(ids),
    ctx.db
      .prepare(
        `SELECT id, moment, room, taken_on AS takenOn, created_at AS createdAt FROM files
         WHERE ${inTenancy} AND room IS NOT NULL AND content_type LIKE 'image/%' ORDER BY created_at, rowid`,
      )
      .bind(ids),
    ctx.db
      .prepare(
        `SELECT f.id, f.name, f.content_type AS contentType, f.size_bytes AS sizeBytes, f.created_at AS createdAt,
                (SELECT paper FROM signings WHERE file_id = f.id AND status = 'done') AS signed
         FROM files f
         WHERE f.${inTenancy} AND f.room IS NULL AND f.kind = 'document'
           AND NOT EXISTS (SELECT 1 FROM signings WHERE sent_file_id = f.id)
           AND NOT EXISTS (SELECT 1 FROM notices n JOIN json_each(n.files_json) one ON one.value = f.id
                           WHERE n.${inTenancy})
         ORDER BY f.created_at, f.rowid`,
      )
      .bind(ids),
    ctx.db
      .prepare(
        `SELECT r.title, r.created_at AS createdAt, r.reported_by AS reportedBy, r.done_on AS doneOn, v.name AS vendor
         FROM repairs r LEFT JOIN vendors v ON v.id = r.vendor_id
         WHERE r.property_id = ?1 AND (r.unit_id IS ?2 OR r.unit_id IS NULL)
           AND substr(r.created_at, 1, 10) >= ?3 AND (?4 IS NULL OR substr(r.created_at, 1, 10) <= ?4)
         ORDER BY r.created_at, r.rowid`,
      )
      .bind(lease.propertyId, lease.unitId, first.startsOn, lease.movedOutOn),
  ]);
  const booked = (entries?.results ?? []) as EntryRow[];
  return {
    leaseId: lease.id,
    clusterId: ctx.clusterId,
    propertyId: lease.propertyId,
    state: lease.state,
    place: placeOf(lease),
    address,
    landlords,
    hasOwners: owners.length > 0,
    tenants: tenantsOf(lease),
    leases: tenancy.map(({ startsOn, endsOn, rentCents }) => ({
      startsOn,
      endsOn,
      rent: fromCents(rentCents),
    })),
    movedOutOn: lease.movedOutOn,
    today,
    history: rentHistory(
      tenancy.map((one) => ({
        terms: termsOf(one),
        entries: booked.filter((entry) => entry.leaseId === one.id),
      })),
      today,
    ),
    charges: booked.flatMap(({ kind, on, cents, note }) =>
      kind === 'late_fee' || kind === 'charge' ? [{ on, what: kind, amount: fromCents(cents), note }] : [],
    ),
    notices: ((notices?.results ?? []) as NoticeRow[]).map(presentNotice),
    messages: ((messages?.results ?? []) as MessageRow[]).map(presentMessage),
    rooms: roomsOf((notes?.results ?? []) as ConditionNote[], (photos?.results ?? []) as PhotoRow[]),
    deposit:
      first.depositCents === 0 && lease.depositCents === 0
        ? null
        : {
            amount: fromCents(lease.depositCents || first.depositCents),
            settledOn: lease.depositSettledOn,
            deductions: (JSON.parse(lease.deductionsJson) as { what: string; cents: number }[]).map(
              ({ what, cents }) => ({ what, amount: fromCents(cents) }),
            ),
            forwardingAddress: lease.forwardingAddress,
          },
    repairs: ((repairs?.results ?? []) as (Omit<ProofRepair, 'reportedOn'> & { createdAt: string })[]).map(
      ({ createdAt, ...repair }) => ({ ...repair, reportedOn: dayOf(createdAt, HOME_TIME_ZONE) }),
    ),
    files: (files?.results ?? []) as unknown as ProofFile[],
  };
}

export const proofOperations = [
  clusterRead({
    name: 'get_proof',
    description:
      'Get the records of one tenancy, for a judge. That is the lease, rent alone line by line, notices, sent messages, rooms at move-in and move-out, the deposit, and repairs, over all renewals. `gaps` says what is missing for that kind of case. The owner makes the PDF on the website, at `page`. It’s what the records say, and not legal advice, so never tell them that they will win.',
    input: z.strictObject({
      leaseId: id,
      about: z
        .enum(PROOF_CASES)
        .default('rent')
        .describe(
          'rent: they don’t pay. leaving: they broke the lease or won’t leave. deposit: what was kept',
        ),
      today: date.optional().describe("The person's own date. Leave out to use UTC."),
    }),
    role: 'viewer',
    findCluster: (db, input) => leaseClusterOf(db, input.leaseId),
    async read(ctx, { leaseId, about, today }): Promise<{ proof: Proof; gaps: ProofGap[]; page: string }> {
      const proof = await gatherProof(ctx, leaseId, dayFor(ctx, today));
      const page = new URL(
        `/leases/${leaseId}/proof?about=${about satisfies ProofCase}`,
        ctx.settings.appUrl,
      );
      return { proof, gaps: proofGaps(proof, about), page: page.toString() };
    },
  }),
];
