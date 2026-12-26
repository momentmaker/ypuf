import type { ConditionNote, Moment } from '../shared/records.ts';

interface About {
  notes: readonly ConditionNote[];
  leaseId: string;
  room: string;
  moment: Moment;
}

/** `own` is on this lease and can be changed here. The `earlier` ones are on the leases that it renews. */
export function notesAbout({ notes, leaseId, room, moment }: About): { own: string; earlier: string[] } {
  const all = notes.filter((one) => one.room === room && one.moment === moment);
  return {
    own: all.find((one) => one.leaseId === leaseId)?.note ?? '',
    earlier: all.filter((one) => one.leaseId !== leaseId).map(({ note }) => note),
  };
}
