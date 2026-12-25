import type { AiChange } from '../shared/ai-changes.ts';
import { MS_PER_HOUR } from '../shared/dates.ts';

/** What one AI did in one go. */
export interface Visit {
  agent: string;
  person: string | null;
  /** When it did the last thing. */
  endedAt: string;
  /** Newest first. */
  changes: AiChange[];
}

/** With a longer break than this, it's another visit. */
const LONGEST_BREAK_MS = MS_PER_HOUR / 2;

/** `changes` are newest first, and so are the visits. */
export function toVisits(changes: AiChange[]): Visit[] {
  const visits: Visit[] = [];
  for (const change of changes) {
    const visit = visits.at(-1);
    const next = visit?.changes.at(-1);
    const isSameVisit =
      visit?.agent === change.agent &&
      visit.person === change.person &&
      Date.parse(next?.createdAt ?? '') - Date.parse(change.createdAt) <= LONGEST_BREAK_MS;
    if (visit && isSameVisit) visit.changes.push(change);
    else
      visits.push({
        agent: change.agent,
        person: change.person,
        endedAt: change.createdAt,
        changes: [change],
      });
  }
  return visits;
}
