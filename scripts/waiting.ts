import { d1, isWhere } from './database.ts';

const [where] = process.argv.slice(2);
if (!isWhere(where)) {
  console.error('Usage: pnpm waiting --remote|--local');
  process.exit(1);
}

/** Only counts, because nobody agreed to have their address read out. */
const COUNTS = `
  SELECT (SELECT count(*) FROM reminders WHERE confirmed_at IS NOT NULL) AS people,
         (SELECT count(*) FROM reminders WHERE confirmed_at IS NULL) AS unconfirmed,
         (SELECT count(*) FROM reminders WHERE confirmed_at IS NOT NULL AND wants_opening = 1) AS opening,
         (SELECT count(*) FROM reminder_homes h JOIN reminders r ON r.id = h.reminder_id
          WHERE r.confirmed_at IS NOT NULL) AS homes`;

const [{ results }] = JSON.parse(d1(['raw'], ['--sql', COUNTS], where)) as [
  { results: { rows: [people: number, unconfirmed: number, opening: number, homes: number][] } },
];
const [people, unconfirmed, opening, homes] = results.rows[0] ?? [0, 0, 0, 0];
console.log(
  `${people} on the list. They asked about ${homes} homes, and ${opening} want to hear when ypuf opens.`,
);
console.log(`${unconfirmed} more haven't clicked the link in their first email.`);
