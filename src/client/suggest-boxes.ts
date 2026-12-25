import {
  type Box,
  FACTS,
  type FactId,
  type Goes,
  MOST_BOXES,
  PAGE_PARTS,
  type Place,
  type SignerPlace,
} from '../shared/own-papers.ts';

/** Everything in points, from the top left corner of the page as it shows. */
export interface Words {
  text: string;
  x: number;
  /** The line that the letters stand on. */
  y: number;
  width: number;
  size: number;
}

export interface Rule {
  x: number;
  y: number;
  width: number;
}

interface Upright {
  x: number;
  y: number;
  height: number;
}

interface Area extends Rule {
  height: number;
}

export interface FormField extends Area {
  name: string;
  isTick: boolean;
}

export interface PageContent {
  width: number;
  height: number;
  words: Words[];
  /** Lines that were drawn, not typed. */
  rules: Rule[];
  /** Drawn from top to bottom, such as the ones in a table. */
  uprights: Upright[];
  /** Small empty squares. */
  squares: Area[];
  fields: FormField[];
}

/** How wide some words are next to others. Only the shares matter. */
export type Measure = (words: string) => number;

/** A place to fill in, and the words around it that say with what. */
interface Gap extends Area {
  isTick: boolean;
  /** Everything on the same line. */
  row: string;
  /** Before the first box to tick on the same line. */
  question: string;
  /** Words in brackets right behind it, such as "(date)". */
  after: string;
  pageHeight: number;
  before: string;
  below: string;
}

const LINE = /_{3,}/g;
const TICK = /\[ ?\]|\( {0,3}\)|[☐□❏❑❒]/g;
const SHORTEST_RULE = 24;
const SIZE = { text: 15, signature: 26 };
const SAME_LINE = 5;
const CAPTION_WITHIN = 15;
/** A caption can be longer when it says who signs, and is no wider than its line. */
const MOST_IN_CAPTION = { usual: 4, signing: 8 };
const PIECES_WITHIN = 3;
const STANDS_WITHIN = 9;
/** Words before a line often reach a little into it. */
const TOUCHES = 5;
const LOST = '\ufffd';
const SQUARE = { least: 6, most: 18, off: 3 };
const ROW = { most: 15, least: 9 };
/** Lines of one answer are this close to each other. */
const NEXT_LINE_WITHIN = 20;
const WIDEST_SPACE = 0.32;
/** The row for initials at the bottom of every page. */
const FOOTER = { from: 0.88, widest: 60, betweenTwo: 4 };

const partOf = (words: Words, from: number, to: number, measure: Measure): Rule => {
  const all = measure(words.text) || 1;
  const start = (measure(words.text.slice(0, from)) / all) * words.width;
  const end = (measure(words.text.slice(0, to)) / all) * words.width;
  return { x: words.x + start, y: words.y, width: end - start };
};

const overlaps = (one: Rule, other: Rule): boolean =>
  one.x < other.x + other.width && other.x < one.x + one.width;

const covers = (area: Area, { x, y, width }: Rule): boolean =>
  overlaps(area, { x, y, width }) && y >= area.y - SAME_LINE && y <= area.y + area.height + SAME_LINE;

/** A line that meets one going down is part of a table, or of a frame. */
const isInTable = ({ x, y, width }: Rule, uprights: readonly Upright[]): boolean =>
  uprights.some(
    (one) =>
      one.height >= SQUARE.least &&
      one.x >= x - 2 &&
      one.x <= x + width + 2 &&
      one.y <= y + 2 &&
      one.y + one.height >= y - 2,
  );

const isWords = (text: string): boolean => /[\p{L}\p{N}]/u.test(text);
/** Something that shows, even when the PDF doesn't say which letters it has. */
const isInk = (text: string): boolean => /[^\s_]/.test(text);

/** The words that stand on the same line, between the last place to fill in and this one. */
function wordsBefore({ words, rules }: PageContent, gap: Rule, measure: Measure): string {
  const onLine = words
    .filter(({ y, x }) => Math.abs(y - gap.y) <= SAME_LINE && x < gap.x + 1)
    .sort((a, b) => a.x - b.x);
  const said = onLine
    .map((one) => {
      const ends = one.x + one.width;
      if (ends <= gap.x + 1) return one.text;
      const share = (gap.x - one.x) / one.width;
      let end = 0;
      while (
        end < one.text.length &&
        measure(one.text.slice(0, end + 1)) / measure(one.text) <= share + 0.002
      )
        end += 1;
      return one.text.slice(0, end);
    })
    .join(' ');
  const lastRule = rules
    .filter(
      ({ x, y, width }) => width >= SHORTEST_RULE && Math.abs(y - gap.y) <= SAME_LINE && x + width <= gap.x,
    )
    .reduce((most, { x, width }) => Math.max(most, x + width), 0);
  const sinceRule =
    lastRule === 0
      ? said
      : onLine
          .filter(({ x }) => x >= lastRule - 1)
          .map(({ text }) => text)
          .join(' ');
  return sinceRule.split(LINE).at(-1)?.split(TICK).at(-1) ?? '';
}

/** The sides of a box to tick, and their shadows. */
const isSideOf = ({ x, y, height }: Upright, square: Area): boolean =>
  height <= SQUARE.most &&
  Math.abs(y - square.y) <= SQUARE.off &&
  x >= square.x - 1 &&
  x <= square.x + square.width + SQUARE.off;

const RUNS = /\S+(?: \S+)*/g;
/** One piece of text can have words far apart from each other, with only spaces between them. */
const runsOf = (one: Words, measure: Measure): (Rule & { text: string })[] =>
  [...one.text.matchAll(RUNS)].map(({ 0: text, index }) => ({
    ...partOf(one, index, index + text.length, measure),
    text,
  }));

/** A whole sentence below a line is only the next part of the form. */
function isCaption({ text, x, width }: Rule & { text: string }, gap: Rule): boolean {
  const { length } = text.split(/\s+/);
  if (text.endsWith(':')) return false;
  if (length <= MOST_IN_CAPTION.usual) return true;
  const near = text.toLowerCase();
  const isAsWide = x >= gap.x - TOUCHES && x + width <= gap.x + gap.width + TOUCHES;
  const isAboutSigning = SIGNATURE.test(near) || TENANT.test(near) || LANDLORD.test(near);
  return length <= MOST_IN_CAPTION.signing && isAsWide && isAboutSigning && !text.endsWith('.');
}

/** The words right under a line, such as "Tenant" or "Date". */
function wordsBelow({ words }: PageContent, gap: Rule, measure: Measure): string {
  return words
    .filter(({ y, text }) => y > gap.y + SAME_LINE && y <= gap.y + CAPTION_WITHIN && isWords(text))
    .flatMap((one) => runsOf(one, measure))
    .filter((run) => overlaps(run, gap))
    .sort((a, b) => a.y - b.y)
    .slice(0, 1)
    .filter((run) => isCaption(run, gap))
    .map(({ text }) => text)
    .join('');
}

/** The words after a small box, up to the next one. */
function wordsAfter({ words }: PageContent, gap: Rule, measure: Measure): string {
  const after = words
    .filter(({ x, width, y }) => Math.abs(y - gap.y) <= SAME_LINE && x + width > gap.x + gap.width)
    .sort((a, b) => a.x - b.x)
    .map((one) => {
      const inside = (gap.x + gap.width - one.x) / one.width;
      if (inside <= 0) return one.text;
      let start = 0;
      while (
        start < one.text.length &&
        measure(one.text.slice(0, start)) / measure(one.text) < inside - 0.002
      )
        start += 1;
      return one.text.slice(start);
    })
    .join(' ');
  return after.split(TICK)[0]?.split(LINE)[0] ?? '';
}

/** Boxes to tick that were drawn as separate lines. */
function squaresFrom(uprights: readonly Upright[]): Area[] {
  const sides = uprights
    .filter(({ height }) => height >= SQUARE.least && height <= SQUARE.most)
    .sort((a, b) => (Math.abs(a.y - b.y) <= 1 ? a.x - b.x : a.y - b.y));
  const found: Area[] = [];
  for (const left of sides) {
    const isKnown = found.some(
      (one) =>
        Math.abs(one.y - left.y) <= SQUARE.off &&
        left.x >= one.x - 1 &&
        left.x <= one.x + one.width + SQUARE.off,
    );
    if (isKnown) continue;
    const right = sides.find(
      (one) =>
        Math.abs(one.y - left.y) <= 1 &&
        one.x - left.x >= SQUARE.least &&
        Math.abs(one.x - left.x - left.height) <= SQUARE.off,
    );
    if (right) found.push({ x: left.x, y: left.y, width: right.x - left.x, height: left.height });
  }
  return found;
}

/** Pieces of one line, such as when it was drawn from tab to tab. */
function joined(rules: readonly Rule[]): Rule[] {
  const sorted = [...rules].sort((a, b) => (Math.abs(a.y - b.y) <= 1 ? a.x - b.x : a.y - b.y));
  const lines: Rule[] = [];
  for (const rule of sorted) {
    const last = lines.at(-1);
    if (last && Math.abs(last.y - rule.y) <= 1 && rule.x <= last.x + last.width + PIECES_WITHIN) {
      last.width = Math.max(last.width, rule.x + rule.width - last.x);
    } else lines.push({ ...rule });
  }
  return lines;
}

/** One letter that is as thin as a space is one, when the PDF doesn't say which letter it is. */
const isSpace = ({ text, width, size }: Words): boolean => text === LOST && width <= size * WIDEST_SPACE;

/** Whether something stands on it already: an answer, or a heading that it underlines. */
const isTaken = (gap: Rule, words: readonly Words[], measure: Measure): boolean =>
  words
    .filter((one) => !isSpace(one) && one.y <= gap.y + 1 && gap.y - one.y <= STANDS_WITHIN)
    .flatMap((one) => runsOf(one, measure))
    .some(
      ({ text, x, width }) =>
        isInk(text) && Math.min(gap.x + gap.width, x + width) - Math.max(gap.x, x) > TOUCHES,
    );

/** Such as "(date)" right behind a line, which says what goes on it. */
const BRACKETS = /^\s*\(([^)]{1,30})\)/;

const rowOf = ({ words }: PageContent, { y }: Rule): string =>
  words
    .filter((one) => Math.abs(one.y - y) <= SAME_LINE)
    .map(({ text }) => text)
    .join(' ');

/** As far as the next line up, so that boxes in tight rows don't cover each other. */
function roomAbove(gap: Rule, others: readonly Rule[]): number {
  const above = others
    .filter((other) => gap.y - other.y > SAME_LINE && gap.y - other.y < ROW.most && overlaps(gap, other))
    .map(({ y }) => gap.y - y - 0.5);
  return above.length === 0 ? Number.POSITIVE_INFINITY : Math.max(ROW.least, Math.min(...above));
}

type Found = Rule & { isTick: boolean };

/** The words behind a box to tick are only its own, up to the next one on the same line. */
function upToNext(page: PageContent, gap: Rule, all: readonly Found[]): PageContent {
  const next = all
    .filter(({ x, y }) => Math.abs(y - gap.y) <= SAME_LINE && x > gap.x + gap.width)
    .reduce((least, { x }) => Math.min(least, x), Number.POSITIVE_INFINITY);
  return { ...page, words: page.words.filter(({ x }) => x < next) };
}

function sinceLastTick(page: PageContent, gap: Rule, all: readonly Found[]): PageContent {
  const last = all
    .filter(({ x, y, isTick }) => isTick && Math.abs(y - gap.y) <= SAME_LINE && x < gap.x)
    .reduce((most, { x }) => Math.max(most, x), 0);
  return { ...page, words: page.words.filter(({ x, width }) => x + width > last) };
}

function questionOn({ words }: PageContent, gap: Rule, all: readonly Found[]): string {
  const first = all
    .filter(({ y, isTick }) => isTick && Math.abs(y - gap.y) <= SAME_LINE)
    .reduce((least, { x }) => Math.min(least, x), gap.x);
  return words
    .filter(({ x, y }) => Math.abs(y - gap.y) <= SAME_LINE && x < first)
    .map(({ text }) => text.split(TICK)[0] ?? '')
    .join(' ');
}

/** An answer behind its box, with the next question behind it: "no Pets?" */
const ANSWER_AND_MORE = /^\s*(yes|no|n\/a)[\s,]+(\S.*[?:])\s*$/i;

/** What each box is about: the words before the first one on its line, or a question that came since. */
function withQuestions(ticks: readonly Gap[], firstOn: (gap: Gap) => string): Gap[] {
  let last: Gap | null = null;
  let question = '';
  return [...ticks].sort(inReadingOrder).map((gap) => {
    if (!last || Math.abs(last.y - gap.y) > SAME_LINE) question = firstOn(gap);
    last = gap;
    const asked = question;
    const [, answer = gap.before, next] = ANSWER_AND_MORE.exec(gap.before) ?? [];
    if (next) question = next;
    else if (/[?:]\s*$/.test(gap.before)) question = gap.before;
    return { ...gap, before: answer, question: asked };
  });
}

const inReadingOrder = (a: Rule, b: Rule): number =>
  Math.abs(a.y - b.y) <= SAME_LINE ? a.x - b.x : a.y - b.y;

const isRightAbove = (one: Rule, gap: Rule): boolean =>
  gap.y - one.y > SAME_LINE && gap.y - one.y <= NEXT_LINE_WITHIN && overlaps(one, gap);

/** A long line with nothing before it only parts the page, unless it goes on from the line above. */
function isToFill(gap: Gap, above: readonly Gap[], page: PageContent): boolean {
  const { isTick, before, below, width } = gap;
  if (isTick || isInk(before) || isWords(below) || width < page.width / 2) return true;
  return above.some((one) => !one.isTick && isRightAbove(one, gap));
}

/** Some PDFs have the whole line as one piece of text, with spaces where the boxes are. */
const cutAtBoxes = (words: readonly Words[], boxes: readonly Area[], measure: Measure): Words[] =>
  words.flatMap((one) =>
    boxes.some((box) => covers(box, one) && box.x > one.x)
      ? runsOf(one, measure).map((run) => ({ ...one, ...run }))
      : [one],
  );

function gapsOn(content: PageContent, measure: Measure): Gap[] {
  const { rules, uprights, squares, fields } = content;
  const boxes = [...squares, ...squaresFrom(uprights)];
  const words = cutAtBoxes(content.words, boxes, measure);
  const page = { ...content, words };
  const typed = words.flatMap((one) => {
    const others = words.filter((other) => other !== one);
    const placesOf = (pattern: RegExp, isTick: boolean) =>
      [...one.text.matchAll(pattern)].map(({ index, 0: { length } }) => ({
        ...partOf(one, index, index + length, measure),
        isTick,
      }));
    return [...placesOf(LINE, false), ...placesOf(TICK, true)].filter(
      (gap) => !isTaken(gap, others, measure),
    );
  });
  const inTables = uprights.filter((one) => !boxes.some((box) => isSideOf(one, box)));
  const drawn = [
    ...joined(rules)
      .filter((rule) => rule.width >= SHORTEST_RULE && !isInTable(rule, inTables))
      .map((rule) => ({ ...rule, isTick: false })),
    ...boxes.map(({ x, y, width, height }) => ({ x, y: y + height, width, isTick: true })),
  ].filter((gap) => !isTaken(gap, words, measure));
  const isOnPage = ({ x, y, width }: Rule): boolean =>
    x >= 0 && x + width <= page.width && y > 0 && y <= page.height;
  const all = [...typed, ...drawn].filter((gap) => !fields.some((field) => covers(field, gap)));
  const isBehindTick = (gap: Rule): boolean =>
    all.some(({ isTick, x, y }) => isTick && Math.abs(y - gap.y) <= SAME_LINE && x < gap.x);
  const beforeLine = (gap: Found): string => {
    const said = wordsBefore(sinceLastTick(page, gap, all), gap, measure).replace(BRACKETS, '');
    return (isBehindTick(gap) && ANSWER_AND_MORE.exec(said)?.[2]) || said;
  };
  const described: Gap[] = all.map(({ isTick, ...gap }) => ({
    ...gap,
    isTick,
    pageHeight: page.height,
    height: isTick ? gap.width : SIZE.text,
    before: isTick ? wordsAfter(upToNext(page, gap, all), gap, measure) : beforeLine({ ...gap, isTick }),
    after: isTick ? '' : (BRACKETS.exec(wordsAfter(page, gap, measure))?.[1] ?? ''),
    row: rowOf(page, gap),
    question: '',
    below: isTick ? '' : wordsBelow(page, gap, measure),
  }));
  const asked = [
    ...described.filter(({ isTick }) => !isTick),
    ...withQuestions(
      described.filter(({ isTick }) => isTick),
      (gap) => questionOn(page, gap, all),
    ),
  ];
  const found: Gap[] = [];
  for (const gap of asked.sort((a, b) => a.y - b.y)) if (isToFill(gap, found, page)) found.push(gap);
  const named = fields.map(({ name, ...field }) => ({
    ...field,
    y: field.y + field.height,
    pageHeight: page.height,
    before: inWords(name),
    after: '',
    row: '',
    question: '',
    below: '',
  }));
  const gaps = [...found, ...named].filter(isOnPage).sort(inReadingOrder);
  return gaps.map((gap) => ({ ...gap, height: Math.min(gap.height, roomAbove(gap, gaps)) }));
}

/** Such as "Tenant Signature 1" for a field called "TenantSignature1" or "Tenant_Signature_1". */
const inWords = (name: string): string => name.replace(/_+/g, ' ').replace(/([a-z])(?=[A-Z0-9])/g, '$1 ');

const SIGNATURE = /\bsignatures?\b|\bsigned( by)?\W*$|\bsigns?( here)?\W*$/;
const LANDLORD = /landlord|owner|lessor|manager|agent/;
const TENANT = /tenant|resident|lessee|renter|occupant|applicant/;
/** Nothing but who it is, such as "& Landlord" or "Landlord or Landlord's Representative". */
const ONLY_NAMES =
  /^((and|or|the|s|authorized|representative|((co-?)?(tenant|applicant)|resident|lessee|renter|landlord|owner|lessor|manager|agent)s?)( |$))+$/;

/** About somebody or something else than this rental and its lease. A question is better than a wrong answer. */
const NOT_THIS =
  /\b(pets?|late|fees?|keys?|clean\w*|animals?|emergency|guarantor|parking|vehicles?|employ\w*|income|previous|prior|former|current|supervisor|birth|moved?|reason|other|bank|references?|relationship|license|agent|manager|applicant|co-applicant|forwarding|mailing)\b(?!(?<=\bmove)[- ]in\b)/;
const NOT_THIS_ROW = /\b(moved|move-out|employ\w*|income|previous|former|emergency|supervisor)\b/;

/** In this order. Names only count right before a line, because they come up in every other sentence. */
const FACT_FOR: [RegExp, FactId][] = [
  [/\b(tenant|resident|lessee|renter)\b.*\b(phone|cell|mobile)\b/, 'tenantPhones'],
  [/\b(tenant|resident|lessee|renter)\b.*\be-?mail\b/, 'tenantEmails'],
  [/\b(landlord|owner|lessor)\b.*\be-?mail\b/, 'landlordEmail'],
  [/\b(due on|day of (the|each) month|due day)\b/, 'dueDay'],
  [/\bdeposit\b/, 'deposit'],
  [/\brent(al)?\b(?! (home|unit|address|property))/, 'rent'],
  [/\b(begin\w*|commenc\w*|start\w*|from|move[- ]?in date|date of move[- ]?in)\b/, 'startsOn'],
  [/\b(end|ends|ending|expir\w*|terminat\w*|until|through)\b/, 'endsOn'],
  [/^zip( code)?$/, 'zip'],
  [/^city$/, 'city'],
  [
    /\b(property|premises|rental|dwelling)( address)?$|\b(located|property|premises|home|rental|dwelling) at$/,
    'address',
  ],
  [/\baddress of (the |your )?(property|premises|rental|home|unit)$|\bconcerning$/, 'address'],
  [/\b(landlord|owner|lessor)s?( s)?( name| s name)?$/, 'landlords'],
  [/\b(tenant|resident|lessee|renter)s?( s)?( name| s name)?s?$/, 'tenants'],
  [/^(date|dated|today|today s date)$/, 'today'],
];

/** Only small letters and single spaces, so that "Tenant(s):" and "Tenant’s" are the same as "tenant s". */
const inPlain = (text: string): string =>
  text
    .toLowerCase()
    .replace(/[^\p{L}\p{N}-]+/gu, ' ')
    .trim();

function factFor(near: string, row: string): FactId | null {
  const said = inPlain(lastWords(lastSentence(near)));
  if (NOT_THIS.test(said) || NOT_THIS_ROW.test(inPlain(row))) return null;
  return FACT_FOR.find(([pattern]) => pattern.test(said))?.[1] ?? null;
}

const MOST_WORDS = 6;
const LONGEST_LABEL = 100;

/** Such as "Lawn care is done by" for "3. Lawn care is done by: ". */
const labelFrom = (text: string): string =>
  text
    .replace(/[_$:[\]☐□❏❑❒\ufffd]+/g, ' ')
    .replace(/\(s\)/g, 's')
    .replace(/^\s*\d+[.)]\s*/, '')
    .trim()
    .split(/\s+/)
    .slice(-MOST_WORDS)
    .join(' ')
    .slice(0, LONGEST_LABEL);

/** Shortens the start and not the ending, so that two labels never turn into the same one. */
const labelWith = (start: string, ending: string): string =>
  start.slice(0, LONGEST_LABEL - ending.length) + ending;

const ENDS_SENTENCE = /[.;?!]\s+(?=\S)/;
/** The words before a line end there, and the ones after a box to tick start there. */
const lastSentence = (text: string): string => text.split(ENDS_SENTENCE).at(-1) ?? '';
const firstSentence = (text: string): string => text.split(ENDS_SENTENCE)[0]?.replace(/[.;]\s*$/, '') ?? '';

type Side = 'tenant' | 'landlord';
const MOST_ON: Record<Side, number> = { tenant: 4, landlord: 2 };
const sideOf = (near: string): Side => (LANDLORD.test(near) ? 'landlord' : 'tenant');
const personAt = (side: Side, count: number): SignerPlace =>
  `${side}${Math.min(count, MOST_ON[side])}` as SignerPlace;

interface Spot {
  page: number;
  x: number;
  y: number;
}

interface Signed extends Spot {
  who: SignerPlace;
}

const isSameLine = (one: Spot, other: Spot): boolean =>
  one.page === other.page && Math.abs(one.y - other.y) <= SAME_LINE;

const countOf = (signed: Signed[], side: Side): number =>
  signed.filter(({ who }) => who.startsWith(side)).length;

/** Who signs where, from top to bottom and from left to right. */
class Signers {
  readonly #signatures: Signed[] = [];
  readonly #initials: Signed[] = [];

  signs(spot: Spot, side: Side): SignerPlace {
    const who = personAt(side, countOf(this.#signatures, side) + 1);
    this.#signatures.push({ ...spot, who });
    return who;
  }

  /** A date belongs to the signature before it on the same line. */
  signedBefore(spot: Spot): SignerPlace | null {
    return (
      this.#signatures.filter((other) => isSameLine(other, spot) && other.x < spot.x).at(-1)?.who ?? null
    );
  }

  /** On each line, one person after the other. */
  initials(spot: Spot, side: Side): SignerPlace {
    const beside = this.#initials.filter((other) => isSameLine(other, spot));
    const who = personAt(side, countOf(beside, side) + 1);
    this.#initials.push({ ...spot, who });
    return who;
  }

  /** Whose initials were the last ones on this line. */
  initialsBefore(spot: Spot): Side | null {
    const last = this.#initials.filter((other) => isSameLine(other, spot)).at(-1);
    return last ? (last.who.startsWith('landlord') ? 'landlord' : 'tenant') : null;
  }
}

/** "Yes" alone says nothing, so it gets the question before it. */
function tickLabel({ before, question }: Gap): string {
  const label = labelFrom(firstSentence(before));
  const isAnswer = /^(yes|no|n\/a)$/i.test(label);
  return isAnswer && isWords(question) ? labelWith(labelFrom(lastSentence(question)), ` ${label}`) : label;
}

const wordsFor = ({ after }: Gap, said: string): string =>
  labelWith(labelFrom(lastSentence(said)), after && ` (${after})`).trim();

function guess(gap: Gap, page: number, signers: Signers): Goes {
  if (gap.isTick) return { kind: 'tick', label: tickLabel(gap) };
  const spot = { page, x: gap.x, y: gap.y };
  const hasBefore = isWords(gap.before);
  const said = hasBefore ? gap.before : gap.below;
  const near = said.toLowerCase();
  const isInFooter = gap.y > gap.pageHeight * FOOTER.from && gap.width <= FOOTER.widest;
  // Without words to go by, whoever comes after a longer text in the row is the landlord.
  const isUnread = isInFooter && gap.before.includes(LOST);
  const last = signers.initialsBefore(spot);
  const isBehindMore = isUnread && last !== null && gap.before.trim().length > FOOTER.betweenTwo;
  const side = isWords(near) ? sideOf(near) : isBehindMore ? 'landlord' : (last ?? 'tenant');
  const isNamed = ONLY_NAMES.test(inPlain(near));
  const isNext = !isWords(near) && last !== null;
  if (/\binitials?\b/.test(near) || isNext || isUnread || (isInFooter && hasBefore && isNamed)) {
    return { kind: 'initials', who: signers.initials(spot, side) };
  }
  const signer = signers.signedBefore(spot);
  if (/\bdate\b/.test(near) && signer) return { kind: 'signed_on', who: signer };
  const isName = /\b(printed|print|name)\b/.test(near);
  if (isName && signer) {
    return { kind: 'text', fact: signer.startsWith('tenant') ? (signer as FactId) : 'landlords', label: '' };
  }
  const isNamedBelow = !hasBefore && !isName && (TENANT.test(near) || LANDLORD.test(near));
  if (SIGNATURE.test(near) || isNamedBelow) {
    return { kind: 'signature', who: signers.signs(spot, sideOf(near)) };
  }
  const fact = isWords(near) ? factFor(near, gap.row) : null;
  return { kind: 'text', fact, label: fact === null ? wordsFor(gap, said) : '' };
}

/** What stands right before a line says more about it than how the sentence began. */
const lastWords = (text: string): string => text.trim().split(/\s+/).slice(-MOST_WORDS).join(' ');

const inParts = (points: number, all: number): number =>
  Math.min(PAGE_PARTS, Math.max(0, Math.round((points / all) * PAGE_PARTS)));

function placeOf(gap: Gap, goes: Goes, page: number, { width, height }: PageContent): Place {
  const tall = goes.kind === 'signature' ? Math.max(SIZE.signature, gap.height) : gap.height;
  const [x, y] = [inParts(gap.x, width), inParts(gap.y + 1 - tall, height)];
  return {
    page,
    x,
    y,
    w: Math.max(1, Math.min(inParts(gap.width, width), PAGE_PARTS - x)),
    h: Math.max(1, Math.min(inParts(tall, height), PAGE_PARTS - y)),
  };
}

const LOST_LETTER = /\ufffd/g;
const MOST_LOST = 0.3;

/** Some PDFs draw their words without saying which letters they are, so nobody but a person can read them. */
export function canRead(pages: readonly PageContent[]): boolean {
  const text = pages
    .flatMap(({ words }) => words.map((one) => one.text))
    .join('')
    .replace(/\s/g, '');
  return text === '' || (text.match(LOST_LETTER)?.length ?? 0) / text.length < MOST_LOST;
}

/** What services for signing add to a PDF. */
const SIGNED =
  /^\W*((docusign )?envelope id\b|(.*\bfinal )?audit (trail|report)\W*$|certificate of completion\W*$)/i;

export const looksSigned = (pages: readonly PageContent[]): boolean =>
  pages.some(({ words }) => words.some(({ text }) => SIGNED.test(text)));

interface Line {
  gap: Gap;
  label: string;
  /** Which line of the same answer it is. */
  line: number;
}

const lineAbove = (gap: Gap, lines: readonly Line[]): Line | undefined =>
  lines
    .filter((one) => isRightAbove(one.gap, gap))
    .reduce<Line | undefined>((most, one) => (most && most.gap.y >= one.gap.y ? most : one), undefined);

/** A first guess at what goes where, from form fields, empty lines, and small boxes. The owner checks each one. */
export function suggestBoxes(pages: readonly PageContent[], measure: Measure): Box[] {
  const signers = new Signers();
  return pages
    .flatMap((content, page) => {
      const gaps = looksSigned([content]) ? [] : gapsOn(content, measure);
      const lines: Line[] = [];
      return gaps.map((gap) => {
        const goes = guess(gap, page, signers);
        const place = placeOf(gap, goes, page, content);
        if (goes.kind !== 'text') return { ...place, goes };
        const above = goes.fact === null && goes.label === '' ? lineAbove(gap, lines) : undefined;
        if (above?.label) {
          const line = above.line + 1;
          lines.push({ gap, label: above.label, line });
          return { ...place, goes: { ...goes, label: labelWith(above.label, `, line ${line}`) } };
        }
        lines.push({ gap, label: goes.label || (goes.fact ? FACTS[goes.fact] : ''), line: 1 });
        return { ...place, goes };
      });
    })
    .slice(0, MOST_BOXES)
    .map((box, i) => ({ id: `found-${i + 1}`, ...box }));
}
