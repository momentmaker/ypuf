import { z } from 'zod';
import { dayOf } from '../../shared/format.ts';
import { fromCents } from '../../shared/money.ts';
import {
  PROOF_CASES,
  type Proof,
  type ProofCase,
  type ProofFile,
  type ProofGap,
  type ProofRepair,
  proofGaps,
} from '../../shared/proof.ts';
import type { RentEntryKind } from '../../shared/rent.ts';
import { rentHistory } from '../../shared/rent-history.ts';
import { HOME_TIME_ZONE } from '../../shared/report.ts';
import type { ClusterContext } from '../context.ts';
import { clusterRead } from '../operation.ts';
import { date, id } from './fields.ts';
import {
  dayFor,
  findLease,
  leaseClusterOf,
  type MessageRow,
  placeOf,
  presentMessage,
  SELECT_MESSAGE,
  tenancyOf,
  tenantsOf,
  termsOf,
} from './leases.ts';
import { type NoticeRow, presentNotice, SELECT_NOTICE } from './notice-rows.ts';
import { factsAbout } from './papers.ts';
import { roomStatements, roomsOf } from './rooms.ts';

interface EntryRow {
  leaseId: string;
  kind: RentEntryKind;
  on: string;
  cents: number;
  note: string | null;
}

export async function gatherProof(ctx: ClusterContext, leaseId: string, today: string): Promise<Proof> {
  const asked = await findLease(ctx, leaseId);
  const tenancy = await tenancyOf(ctx, leaseId);
  const lease = tenancy.at(-1) ?? asked;
  const ids = JSON.stringify(tenancy.map((one) => one.id));
  const first = tenancy[0] ?? lease;
  const { landlords, owners, address } = await factsAbout(ctx, null, { leaseId }, today);
  const inTenancy = 'lease_id IN (SELECT value FROM json_each(?1))';
  const [entries, notices, messages, notes, photos, files, repairs, addresses] = await ctx.db.batch([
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
    ...roomStatements(ctx.db, ids),
    ctx.db
      .prepare(
        `SELECT f.id, f.name, f.kind, f.content_type AS contentType, f.size_bytes AS sizeBytes, f.created_at AS createdAt,
                (SELECT paper FROM signings WHERE file_id = f.id AND status = 'done') AS signed
         FROM files f
         WHERE f.${inTenancy} AND f.room IS NULL AND f.kind IN ('document', 'photo')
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
    ctx.db
      .prepare(
        `SELECT 1 FROM signers signer JOIN signings s ON s.id = signer.signing_id
         WHERE s.${inTenancy} AND signer.new_address IS NOT NULL LIMIT 1`,
      )
      .bind(ids),
  ]);
  const booked = (entries?.results ?? []) as EntryRow[];
  const books = tenancy.map((one) => ({
    terms: termsOf(one),
    entries: booked.filter((entry) => entry.leaseId === one.id),
  }));
  const history = rentHistory(books, today);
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
    leases: tenancy.map(({ id: ownId, startsOn, endsOn, rentCents }) => ({
      id: ownId,
      startsOn,
      endsOn,
      rent: fromCents(rentCents),
    })),
    movedOutOn: lease.movedOutOn,
    today,
    history,
    charges: booked.flatMap(({ kind, on, cents, note }) =>
      kind === 'late_fee' || kind === 'charge' ? [{ on, what: kind, amount: fromCents(cents), note }] : [],
    ),
    notices: ((notices?.results ?? []) as NoticeRow[]).map((notice) => presentNotice(notice, books, today)),
    messages: ((messages?.results ?? []) as MessageRow[]).map(presentMessage),
    rooms: roomsOf(notes?.results, photos?.results),
    deposit:
      first.depositCents === 0 && lease.depositCents === 0
        ? null
        : {
            amount: fromCents(lease.depositCents || first.depositCents),
            settledOn: lease.depositSettledOn,
            deductions: (JSON.parse(lease.deductionsJson) as { what: string; cents: number }[]).map(
              ({ what, cents }) => ({ what, amount: fromCents(cents) }),
            ),
            hasNewAddress: lease.forwardingAddress !== null || (addresses?.results.length ?? 0) > 0,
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
