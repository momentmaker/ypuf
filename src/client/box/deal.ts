import { guessCategory } from '../../shared/expense-words.ts';
import { capitalize } from '../../shared/format.ts';
import type { Expense, ExpenseName } from '../../shared/records.ts';
import { EVERYDAY, isBusiness, isStore, isThing } from './vocabulary.ts';

export interface Deal {
  /** Who got the money. */
  vendor: string;
  /** One of the owner's own names for a cost. */
  name: string;
  what: string;
}

interface Told {
  /** Everything but the amount. */
  rest: string;
  /** What stood on each side of the amount. */
  sides: readonly [string, string];
}

const OWNER_DID =
  /^(?:(?:i|we|just)\s+)*(?:wrote (?:a )?check|sent|gave|paid|pay|spent|bought|got|ordered|purchased|picked up)\b\s*|^(?:买|花|付|支付)了?\s*/i;
const AT_THE_START = /^(?:\s*(?:\b(?:on|for|at|to|from|and)\b|在|[买花付]了?))+\s*/i;
const AT_THE_END = /(?:\s*(?:\b(?:on|for|at|to|from|and|paid|the)|[买花付]了?|在)\s*)+$/i;

const trimmed = (words: string): string =>
  words
    .replace(OWNER_DID, '')
    .replace(AT_THE_START, '')
    .replace(AT_THE_END, '')
    .replace(/^[\s,]+|[\s,]+$/g, '');

const payeeIn = (words: string): string => capitalize(trimmed(words).replace(/^the\s+/i, ''));

const LETTER = /[\p{Script=Latin}\p{N}]/u;

/** The longest of these that stands in the words. */
function knownIn(words: string, known: string[]): { one: string; rest: string } | null {
  const small = words.toLowerCase();
  const [found] = [...new Set(known)]
    .filter((one) => one.length > 1)
    .toSorted((a, b) => b.length - a.length)
    .map((one) => ({ one, at: small.indexOf(one.toLowerCase()) }))
    .filter(
      ({ one, at }) =>
        at >= 0 && !LETTER.test(small.charAt(at - 1)) && !LETTER.test(small.charAt(at + one.length)),
    );
  if (!found) return null;
  const { one, at } = found;
  const rest = trimmed(`${words.slice(0, at).trimEnd()} ${words.slice(at + one.length).trimStart()}`);
  const isAlone = /^(?:bills?|payment)?$/i.test(rest);
  // "Water" alone is who sends that bill. In "water heater" it's a part of something else.
  if (EVERYDAY.has(one.toLowerCase()) && !isAlone) return null;
  return { one, rest: isAlone ? '' : rest };
}

const SHORTEST_START = 4;

/** "Bluebonnet" is enough for Bluebonnet Plumbing, as long as nobody else starts like that. */
function startedBy(words: string, known: string[]): string | null {
  const small = words.toLowerCase();
  const fitting = [...new Set(known)].filter((one) => one.toLowerCase().startsWith(`${small} `));
  return small.length >= SHORTEST_START && fitting.length === 1 ? (fitting[0] ?? null) : null;
}

const isWhat = (words: string): boolean =>
  !isBusiness(words) && !isStore(words) && (guessCategory(words) !== null || isThing(words));

/** Says more about what it was, and not who got the money. */
const AND_SO_ON = /^(?:after|before|since|when|while|during|because|until|with|without|as)\b/i;

/** Who got the money and what for, as far as the words say. `past` is newest first. */
export function dealIn({ rest, sides }: Told, past: Expense[], names: ExpenseName[]): Deal {
  const words = trimmed(rest);
  const vendors = past.flatMap(({ vendor }) => vendor ?? []);
  const store = knownIn(words, vendors);
  if (store) return { vendor: store.one, name: '', what: store.rest };
  const [left, right] = [trimmed(sides[0]), trimmed(sides[1])];
  for (const [one, other] of [
    [words, ''],
    [left, right],
    [right, left],
  ] as const) {
    const started = startedBy(one, vendors);
    if (started) return { vendor: started, name: '', what: other };
  }
  const own = knownIn(
    words,
    names.map(({ name }) => name),
  );
  if (own) {
    const usual = past.find(({ name, vendor }) => name === own.one && vendor !== null);
    // Another name next to it is who got the money this time.
    return own.rest === '' || isWhat(own.rest)
      ? { vendor: usual?.vendor ?? '', name: own.one, what: own.rest }
      : { vendor: capitalize(own.rest), name: own.one, what: '' };
  }
  const said = rest.replace(OWNER_DID, '');
  const [, before = '', vendor, after = ''] =
    /^(.*?)\s*\b(?:at|to|from)\s+(.+?)(?:\s+for\s+(.+))?$/i.exec(said) ?? [];
  if (vendor) return { vendor: payeeIn(vendor), name: '', what: trimmed(before) || trimmed(after) };
  const [, payee = '', what] = /^(.*?)\s*\bfor\s+(.+)$/i.exec(said) ?? [];
  if (what && isWhat(trimmed(payee)))
    return { vendor: '', name: '', what: `${trimmed(payee)} for ${trimmed(what)}` };
  if (what) return { vendor: payeeIn(payee), name: '', what: trimmed(what) };
  if (left !== '' && AND_SO_ON.test(right)) {
    return isWhat(left)
      ? { vendor: '', name: '', what: words }
      : { vendor: capitalize(left), name: '', what: right };
  }
  if (left !== '' && right !== '') {
    const [thing, seller] = isWhat(left) && !isWhat(right) ? [left, right] : [right, left];
    return { vendor: capitalize(seller), name: '', what: thing };
  }
  return isWhat(words)
    ? { vendor: '', name: '', what: words }
    : { vendor: capitalize(words), name: '', what: '' };
}
