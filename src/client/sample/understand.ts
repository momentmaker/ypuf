/** What ypuf makes of a few words. Rules only, like the real one would have, and no AI. */
export interface Understood {
  title: string;
  about: string;
  /** Null when it only leads somewhere. */
  save: string | null;
  to?: string;
}

const TENANTS: Record<string, { name: string; place: string; open: number }> = {
  marcus: { name: 'Marcus Bell', place: 'Fourth Street, Unit A', open: 1450 },
  priya: { name: 'Priya Shah', place: 'Fourth Street, Unit B', open: 745 },
  elena: { name: 'Elena Cruz', place: 'Fourth Street, Unit D', open: 0 },
  grace: { name: 'Grace Lindgren', place: 'Cedar townhouse', open: 0 },
  dana: { name: 'Dana and Lee Ruiz', place: 'Oakline house', open: 0 },
  lee: { name: 'Dana and Lee Ruiz', place: 'Oakline house', open: 0 },
};
const PLACES: [RegExp, string][] = [
  [/\b(oakline|oak)\b/i, 'Oakline house'],
  [/\bcedar\b/i, 'Cedar townhouse'],
  [/\bunit ([a-d])\b/i, 'Fourth Street, Unit '],
  [/\bfourth\b/i, 'Fourth Street'],
];
const STORES: [RegExp, string][] = [
  [/home ?depot|lowe|hardware/i, 'Supplies'],
  [/plumb/i, 'Repairs'],
  [/thumb|lawn|yard|mow/i, 'Yard guy'],
  [/allstate|insur/i, 'Insurance'],
];
const BROKEN = /\b(leak|leaks|leaking|broken|broke|clogged|won.?t|doesn.?t|no heat|no hot water|stuck)\b/i;

const money = (amount: number): string =>
  amount.toLocaleString('en-US', { style: 'currency', currency: 'USD' });

function placeIn(words: string): string | null {
  for (const [pattern, place] of PLACES) {
    const found = pattern.exec(words);
    if (found) return place.endsWith('Unit ') ? `${place}${(found[1] ?? '').toUpperCase()}` : place;
  }
  return null;
}

export function understand(typed: string): Understood | null {
  const words = typed.trim();
  if (words === '') return null;
  const amount = Number(/\$?(\d[\d,]*(?:\.\d{1,2})?)/.exec(words)?.[1]?.replaceAll(',', '') ?? Number.NaN);
  const who = Object.entries(TENANTS).find(([name]) => new RegExp(`\\b${name}\\b`, 'i').test(words))?.[1];
  const place = placeIn(words);
  if (who && /\bpa(id|ys?)\b/i.test(words)) {
    const paid = Number.isNaN(amount) ? who.open : amount;
    const left = who.open - paid;
    const after =
      who.open === 0
        ? 'Counts toward January.'
        : left <= 0
          ? 'Then nothing is open anymore.'
          : `${money(left)} stays open.`;
    return {
      title: `Rent from ${who.name}, ${money(paid)}`,
      about: `${who.place}, today. ${after}`,
      save: 'Put it in the books',
    };
  }
  if (who && /\bmov(ed|es|ing) out\b|\bleft\b|\bleaves\b/i.test(words)) {
    return {
      title: `${who.name} moved out`,
      about: `${who.place}. ypuf starts the deposit’s 30 days, and asks you for photos of each room.`,
      save: 'Yes, they’re out',
    };
  }
  if (BROKEN.test(words)) {
    return {
      title: words.charAt(0).toUpperCase() + words.slice(1),
      about: place
        ? `A repair at ${place}. Bluebonnet Plumbing did the last one.`
        : 'A repair. Which rental is it at?',
      save: 'Add the repair',
    };
  }
  if (!Number.isNaN(amount)) {
    const store = STORES.find(([pattern]) => pattern.test(words));
    const name = words
      .replace(/\$?\d[\d,]*(?:\.\d{1,2})?/, '')
      .replace(/\b(at|for|oakline|cedar|fourth|house|townhouse)\b/gi, '')
      .replace(/[,\s]+/g, ' ')
      .trim();
    return {
      title: `${name === '' ? 'An expense' : name}, ${money(amount)}`,
      about: `${store?.[1] ?? 'ypuf asks you what it was for'}, ${place ?? 'and which rental'}. Today.`,
      save: 'Add the expense',
    };
  }
  if (who)
    return {
      title: who.name,
      about: `${who.place}. ${who.open > 0 ? `${money(who.open)} open` : 'Paid'}.`,
      save: null,
    };
  if (place === 'Oakline house') {
    return { title: place, about: 'Open the rental.', save: null, to: '/sample/app/rentals/oakline' };
  }
  return { title: `Look for “${words}”`, about: 'In expenses, papers, tenants, and repairs.', save: null };
}

export const EXAMPLES = [
  'Marcus paid 1450',
  '84.12 Home Depot, Cedar',
  'The sink leaks in Unit B',
  'Elena moved out',
];
