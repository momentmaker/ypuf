import { MARK, type Piece, unmarked, without } from './piece.ts';
import { amountIn } from './prices.ts';
import { EVERYDAY, isCompanyNext } from './vocabulary.ts';

export interface Place {
  propertyId: string;
  clusterId: string;
  /** What the owner calls it. */
  name: string;
  street: string;
  units: { id: string; name: string }[];
}

export interface Spot {
  place: Place;
  /** Null for the whole place, or when nobody said. */
  unitId: string | null;
}

interface Span {
  at: number;
  end: number;
}

interface Token extends Span {
  /** In small letters, without accents. */
  word: string;
}

const HAN = /\p{Script=Han}/u;
const LETTER = /[\p{Script=Latin}\p{N}]/u;

/** Keeps the length, so that a place in one is the same place in the other. */
const plain = (words: string): string =>
  words.replace(/\p{L}/gu, (letter) => letter.normalize('NFD').charAt(0).toLowerCase());

const tokensOf = (words: string): Token[] =>
  [...plain(words).matchAll(/[\p{Script=Latin}\p{N}]+/gu)].map(({ 0: word, index }) => ({
    word,
    at: index,
    end: index + word.length,
  }));

/** Where a name stands in the words, and not in a longer word or in a number. */
function spanOf(name: string, words: string): Span | null {
  const all = plain(words);
  for (let at = all.indexOf(plain(name)); at >= 0; at = all.indexOf(plain(name), at + 1)) {
    const end = at + name.length;
    const isWhole =
      HAN.test(name) ||
      (!LETTER.test(all.charAt(at - 1)) && !LETTER.test(all.charAt(end)) && !/^[.,]\d/.test(all.slice(end)));
    if (isWhole) return { at, end };
  }
  return null;
}

/** Stores that the owner paid before. Those with one word in their name could also be anything else. */
const storesIn = (words: string, stores: readonly string[]): Span[] =>
  [...new Set(stores)]
    .filter((store) => tokensOf(store).length > 1)
    .flatMap((store) => spanOf(store, words) ?? []);

const isInside = ({ at, end }: Span, spans: readonly Span[]): boolean =>
  spans.some((span) => at >= span.at && end <= span.end);

/** Words that many addresses share, so one of them alone names no rental. Long forms and short ones are the same. */
const SHARED_WORDS: Record<string, string> = Object.fromEntries(
  `street st|avenue ave|road rd|lane ln|drive dr|court ct|circle cir|boulevard blvd|place pl|trail trl|cove cv
   parkway pkwy|highway hwy|loop lp|terrace ter|way|north n|south s|east e|west w|house|home|townhouse|condo|duplex
   triplex|fourplex|apartment apartments apt|unit|building|rental|the|a|of|on|at|in|my|our|and`
    .split(/[|\n]/)
    .flatMap((same) => {
      const [first = '', ...others] = same.trim().split(' ');
      return [first, ...others].map((word) => [word, first]);
    }),
);
const sameWord = (word: string): string => SHARED_WORDS[word] ?? word;
const isTelling = (word: string): boolean => !Object.hasOwn(SHARED_WORDS, word) && !/^\d+$/.test(word);

/** "At Water" and "45, Water" are about the rental, and "water heater" isn't. */
function isPointedAt(words: string, { at, end }: Span): boolean {
  const before = words.slice(0, at);
  const isLast = /^\s*(?:[.,;:!?]|$)/.test(unmarked(words.slice(end)));
  return (
    /\bat\s+(?:the\s+)?$/i.test(before) ||
    (isLast && /(?:\b(?:in|for|on|from)\s+(?:the\s+)?|,\s*)$/i.test(before))
  );
}

interface Run extends Span {
  weight: number;
}

/** With the number of the house, when that's there as well. */
const byWeight = (a: Run, b: Run): number => b.weight - a.weight || b.end - b.at - (a.end - a.at);

/** The words that name a place, as far as they stand together. */
function runOf(name: string, words: string, tokens: Token[]): Run | null {
  if (HAN.test(name)) {
    const span = spanOf(name, words);
    return span && { ...span, weight: name.length };
  }
  const own = tokensOf(name).map(({ word }) => sameWord(word));
  const runs: Token[][] = [];
  for (const token of tokens) {
    const last = runs.at(-1);
    const before = last?.at(-1);
    const isNext = before !== undefined && /^[\s,.]*$/.test(words.slice(before.end, token.at));
    if (!own.includes(sameWord(token.word))) runs.push([]);
    else if (isNext) last?.push(token);
    else runs.push([token]);
  }
  const [best] = runs
    .map((run) => {
      const telling = new Set(run.map(({ word }) => word).filter(isTelling)).size;
      const isWhole = run.length === own.length && own.length > 1;
      return {
        at: run[0]?.at ?? 0,
        end: run.at(-1)?.end ?? 0,
        weight: telling + (isWhole ? 0.5 : 0),
        isOneEverydayWord: run.length === 1 && EVERYDAY.has(run[0]?.word ?? ''),
      };
    })
    .filter((run) => run.weight > 0 && (!run.isOneEverydayWord || isPointedAt(words, run)))
    .toSorted(byWeight);
  return best ?? null;
}

const BEFORE_PLACE = /(?:\b(?:at|in|for|on|from)\s+)?(?:\bthe\s+)?(?:在)?$/i;
const UNIT =
  /(?:\b(?:unit|apt\.?|apartment|suite|ste\.?)\s*#?|#)\s*([a-z0-9]+)(?![a-z0-9])|(?<![a-z0-9])([a-z0-9]+)\s*(?:单元|室|号房)|单元\s*([a-z0-9]+)/gi;

/** Takes out what stands there, with the small words that lead to it. "For unit B toilet" is still for the toilet. */
function withoutPlace(words: string, { at, end }: Span): string {
  const lead = BEFORE_PLACE.exec(words.slice(0, at))?.[0] ?? '';
  const isForMore = /^for\b/i.test(lead) && /^\s*\p{L}/u.test(words.slice(end));
  const from = at - lead.length + (isForMore ? 'for '.length : 0);
  return without(words, from, end - from, MARK.where);
}

/** From the last one to the first, so that each still stands where it was found. */
const withoutPlaces = (words: string, spans: Span[]): string =>
  spans
    .toSorted((a, b) => b.at - a.at)
    .filter(({ at }, i, all) => i === 0 || at !== all[i - 1]?.at)
    .reduce(withoutPlace, words)
    // "Fourth and Cedar" are one answer to where.
    .replace(new RegExp(`${MARK.where}(?:\\s*(?:and|&|,|和)\\s*${MARK.where})+`, 'gi'), MARK.where);

const isUnit = (name: string, word: string): boolean =>
  plain(name).replace(/^(unit|apt|apartment)\s+/, '') === plain(word);

const WHAT_TENANTS_DO =
  /^\s*(?:(?:has|is|will)\s+)?(?:paid|pays|sent|gave|moved|moves|moving|move|left|leaves|leaving|says|said|付|交|搬|说)/i;
const LONG_NUMBER = 3;

/** Whether the word after a building's name is its unit. "Fourth a pipe burst" and "Fourth 2 filters" are not. */
function isUnitAfter(words: string, { word, at, end }: Token): boolean {
  const tail = words.slice(end);
  const isLast = /^\s*[.,]?\s*$/.test(tail);
  if (word === 'a') return isLast || words.charAt(at) === 'A' || WHAT_TENANTS_DO.test(tail);
  if (!/^\d+$/.test(word)) return true;
  if (/^[.,]\d/.test(tail)) return false;
  return (
    word.length >= LONG_NUMBER ||
    WHAT_TENANTS_DO.test(tail) ||
    (isLast && amountIn(words.slice(0, at)).value !== null)
  );
}

/** A unit by its name, such as "unit B" or "Upstairs". `after` is where the name of its building ended. */
function unitsIn(words: string, places: Place[], after: number | null): { span: Span; spots: Spot[] } | null {
  const spotsOf = (name: string): Spot[] =>
    places.flatMap((place) =>
      place.units.filter((unit) => isUnit(unit.name, name)).map(({ id }) => ({ place, unitId: id })),
    );
  // The first one can be the AC unit.
  for (const { 0: all, index: at, ...said } of words.matchAll(UNIT)) {
    const spots = spotsOf(said[1] ?? said[2] ?? said[3] ?? '');
    if (spots.length > 0) return { span: { at, end: at + all.length }, spots };
  }
  const next = after === null ? undefined : tokensOf(words).find(({ at }) => at >= after);
  if (next && after !== null && /^[\s,]*$/.test(words.slice(after, next.at)) && isUnitAfter(words, next)) {
    const right = spotsOf(next.word);
    if (right.length > 0) return { span: next, spots: right };
  }
  const names = places.flatMap(({ units }) => units.map(({ name }) => name));
  for (const name of names.filter((one) => one.length > 2 && !/^\d+$/.test(one))) {
    const span = spanOf(name, words);
    if (span && (!EVERYDAY.has(plain(name)) || isPointedAt(words, span)))
      return { span, spots: spotsOf(name) };
  }
  return null;
}

/** In "Cedar mulch for Oakline", one is what the mulch is made of. "Oakline and Cedar" are both meant. */
function theOneMeant<Place extends { run: Run }>(words: string, places: Place[]): Place[] {
  const [first, second] = places.toSorted((a, b) => a.run.at - b.run.at);
  if (!first || !second || first.run.at === second.run.at) return places;
  if (/^\s*(?:and|&|,|和)\s*$/i.test(words.slice(first.run.end, second.run.at))) return places;
  const meant = places.filter(
    ({ run }) => isPointedAt(words, run) || /^\s*[.,;:!?]?\s*$/.test(words.slice(run.end)),
  );
  return meant.length > 0 ? meant : places;
}

/** Every rental that the words fit. More than one when only the unit has a name in there. */
export function placesIn(words: string, places: Place[], stores: readonly string[] = []): Piece<Spot[]> {
  const taken = storesIn(words, stores);
  const tokens = tokensOf(words).filter((token) => !isInside(token, taken));
  const runs = places
    .map((place) => {
      const [run] = [place.name, place.street]
        .map((name) => runOf(name, words, tokens))
        .filter((one) => one !== null)
        .toSorted(byWeight);
      return { place, run };
    })
    .filter((one): one is { place: Place; run: Run } => one.run !== undefined);
  const most = Math.max(0, ...runs.map(({ run }) => run.weight));
  const named = theOneMeant(
    words,
    runs.filter(({ run }) => run.weight === most),
  );
  const [first] = named;
  if (!first) {
    const unit = unitsIn(words, places, null);
    return unit ? { value: unit.spots, rest: withoutPlace(words, unit.span) } : { value: [], rest: words };
  }
  const whole = named.map(({ place }): Spot => ({ place, unitId: null }));
  const spans = named.map(({ run }) => run);
  const unit = unitsIn(
    words,
    named.map(({ place }) => place),
    first.run.end,
  );
  return unit
    ? { value: unit.spots, rest: withoutPlaces(words, [...spans, unit.span]) }
    : { value: whole, rest: withoutPlaces(words, spans) };
}

/** Names that are also words for a cost, a month, or what somebody does. */
const ALSO_WORDS = new Set(
  `april art august baker banks bill black brook brooks brown bush carpenter cash chase church cook day dawn drew
   field fields frank gene grant gray green guy hall hill hope june keys king lane light long love mark mason may
   painter park parks pat penny pool price ray rice rich rivers rob rose short stone sue summer waters white will
   wood woods young an my to do van so no in on at he she we us it is be by go up or if can as am`.split(
    /\s+/,
  ),
);

const MONTHS = new Set(['april', 'may', 'june', 'august']);
const MOST_DAYS = 31;
/** "Van 1450" and "Van’s sink" are about somebody. "Bill 84" is one, and "May 5" is a day. */
function isNamed(word: string, after: string): boolean {
  if (/^['’]s\b/i.test(after)) return true;
  const [, number] = /^\s+\$?(\d+)/.exec(after) ?? [];
  return number !== undefined && word !== 'bill' && !(MONTHS.has(word) && Number(number) <= MOST_DAYS);
}
const PAID_WHOM = /^\s*(?:(?:i|we|just)\s+)*(?:paid|gave|sent|refunded|venmoed|zelled)\s+(?:back\s+)?$/i;

interface Named {
  tenants: { name: string }[];
}

export interface People<Lease> extends Piece<Lease[]> {
  /** What stood at each mark, in their order. */
  names: string[];
  /** False when the words name one person and then another one. */
  isOnePerson: boolean;
}

/** Everybody whose name fits best. Two tenants can have the same first name. */
export function tenantsIn<Lease extends Named>(
  words: string,
  leases: readonly Lease[],
  stores: readonly string[] = [],
): People<Lease> {
  const everybody = new Set(leases.flatMap(({ tenants }) => tenants.map(({ name }) => plain(name))));
  // The owner may have paid a tenant once, who is still a tenant.
  const taken = storesIn(
    words,
    stores.filter((store) => !everybody.has(plain(store))),
  );
  const tokens = tokensOf(words).filter(
    (token) => !isInside(token, taken) && !isCompanyNext(words.slice(token.end)),
  );
  const isFirst = (at: number) => unmarked(words.slice(0, at)) === '';
  const isName = ({ word, at, end }: Token): boolean =>
    !ALSO_WORDS.has(word) ||
    (isFirst(at) && (WHAT_TENANTS_DO.test(words.slice(end)) || isNamed(word, words.slice(end)))) ||
    (PAID_WHOM.test(words.slice(0, at)) && /^\s+(?:\$?\d|back\b|for\b)/i.test(words.slice(end))) ||
    /\bfrom\s+$/i.test(words.slice(0, at));
  const spansOf = (name: string): Token[] => {
    if (HAN.test(name)) {
      const span = spanOf(name, words);
      return span ? [{ word: name, ...span }] : [];
    }
    const own = tokensOf(name).map(({ word }) => word);
    const spans = tokens.filter(({ word }) => word.length > 1 && own.includes(word));
    const isSure = new Set(spans.map(({ word }) => word)).size > 1 || spans.some(isName);
    return isSure ? spans : [];
  };
  const found = leases
    .map((lease) => {
      const each = lease.tenants.map(({ name }) => spansOf(name));
      return { lease, spans: each.flat(), weight: Math.max(0, ...each.map((spans) => spans.length)) };
    })
    .filter(({ weight }) => weight > 0);
  const most = Math.max(0, ...found.map(({ weight }) => weight));
  const best = found.filter(({ weight }) => weight === most);
  if (best.length === 0) return { value: [], rest: words, names: [], isOnePerson: true };
  const spans = [...new Map(best.flatMap((one) => one.spans).map((span) => [span.at, span])).values()];
  const isAt = (one: { spans: Token[] }, { at }: Token) => one.spans.some((span) => span.at === at);
  const together = joined(words, spans);
  return {
    value: best.map(({ lease }) => lease),
    rest: withoutNames(words, together),
    names: together.map(({ at, end }) => words.slice(at, end)),
    // A part of the name can fit somebody else. Another name in the sentence is another person.
    isOnePerson:
      best.every((one) => spans.every((span) => isAt(one, span))) &&
      found.every((one) => one.spans.every(({ at }) => spans.some((span) => span.at === at))),
  };
}

/** "Dana and Lee" are one answer to who. */
function joined(words: string, spans: Span[]): Span[] {
  const together: Span[] = [];
  for (const { at, end } of spans.toSorted((a, b) => a.at - b.at)) {
    const last = together.at(-1);
    if (last && /^\s*(?:and|&|,)?\s*$/i.test(words.slice(last.end, at))) last.end = end;
    else together.push({ at, end });
  }
  return together;
}

const withoutNames = (words: string, spans: Span[]): string =>
  spans.reduceRight((left, { at, end }) => {
    const lead = /\bfrom\s+$/i.exec(left.slice(0, at))?.[0].length ?? 0;
    return without(left, at - lead, end - at + lead, lead > 0 ? MARK.fromWho : MARK.who);
  }, words);
