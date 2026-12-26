import { dayOf } from '../../shared/format.ts';
import { inEnglish } from '../../shared/own-papers.ts';
import type { PaperPhoto } from '../../shared/papers/paper.ts';
import type { ProofRoom } from '../../shared/proof.ts';
import type { ConditionNote, Moment } from '../../shared/records.ts';
import { HOME_TIME_ZONE } from '../../shared/report.ts';

interface PhotoRow {
  id: string;
  moment: Moment;
  room: string;
  takenOn: string | null;
  createdAt: string;
}

/** The notes and the photos of the rooms on these leases, whose ids are a list in JSON. */
export const roomStatements = (
  db: D1Database,
  leaseIds: string,
): [notes: D1PreparedStatement, photos: D1PreparedStatement] => [
  db
    .prepare(
      `SELECT lease_id AS leaseId, moment, room, note FROM condition_notes
       WHERE lease_id IN (SELECT value FROM json_each(?)) ORDER BY rowid`,
    )
    .bind(leaseIds),
  db
    .prepare(
      `SELECT id, moment, room, taken_on AS takenOn, created_at AS createdAt FROM files
       WHERE lease_id IN (SELECT value FROM json_each(?)) AND room IS NOT NULL AND content_type LIKE 'image/%'
       ORDER BY created_at, rowid`,
    )
    .bind(leaseIds),
];

const photoOf = ({ id, takenOn, createdAt }: PhotoRow): PaperPhoto => ({
  id,
  words:
    takenOn === null ? `Added ${inEnglish(dayOf(createdAt, HOME_TIME_ZONE))}` : `Taken ${inEnglish(takenOn)}`,
});

/** Each room on both days, in the order that somebody walked through them. Takes the answers to roomStatements. */
export function roomsOf(noted: unknown[] | undefined, taken: unknown[] | undefined): ProofRoom[] {
  const notes = (noted ?? []) as ConditionNote[];
  const photos = (taken ?? []) as PhotoRow[];
  const at = (room: string, moment: Moment) => ({
    // A renewal can have its own note about the same room.
    note:
      notes
        .filter((one) => one.room === room && one.moment === moment)
        .map(({ note }) => note)
        .join('\n') || null,
    photos: photos.filter((one) => one.room === room && one.moment === moment).map(photoOf),
  });
  return [...new Set([...notes, ...photos].map(({ room }) => room))].map((room) => ({
    room,
    in: at(room, 'in'),
    out: at(room, 'out'),
  }));
}
