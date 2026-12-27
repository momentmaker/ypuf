import { MARK } from './piece.ts';

/*
 * What a sentence about rent or a move is made of, in its order. Those change what a tenant owes, so one word that isn't
 * in here makes it something to look for. The marks stand for who, where, when, and how much.
 */

const { fromWho: FROM, day: DAY, laterDay: LATER_DAY, someTime: SOME_TIME, amount: AMOUNT, way: WAY } = MARK;
/** A tenant, or whoever lives in the home that has a name here. Not "Marcus’s". */
const WHO = `[${MARK.who}${MARK.where}](?!\\s*['’])`;

/** Chinese says the same things, so it gets the same words. */
const CHINESE: [RegExp, string][] = [
  [/还没|没有?|未|不/g, 'not'],
  [/[付转交]给我/g, 'paid me'],
  [/[付转交]给了?/g, 'paid to'],
  [/[付转交]了/g, 'paid'],
  [/收到了?/g, 'received'],
  [/(?:想|要|会|打算|准备)(?:搬[走出家]?|退租)/g, 'will move out'],
  [/(?:已经)?(?:搬[走出家]?了|退租了)/g, 'moved out'],
  [/搬[走出家]|退租/g, 'moves out'],
  [/房租|租金/g, 'rent'],
  [/\d{1,2}月份?/g, 'month'],
  [/我/g, 'me'],
  [/的/g, ''],
];

export const shapeOf = (words: string): string =>
  CHINESE.reduce((all, [chinese, english]) => all.replace(chinese, ` ${english} `), words.toLowerCase())
    .replace(/\s+/g, ' ')
    .trim();

const MONTH =
  '(?:jan(?:uary)?|feb(?:ruary)?|mar(?:ch)?|apr(?:il)?|may|june?|july?|aug(?:ust)?|sept?(?:ember)?|oct(?:ober)?|nov(?:ember)?|dec(?:ember)?|month)';
/** Which rent it is, with the numbers around it. */
const RENT_WORDS = `(?:the|his|her|their|this|last|for|of|rent|${MONTH}(?:['’]s)?|20[2-4]\\d|[${AMOUNT}${DAY}${SOME_TIME}${WAY}${MARK.where}])`;
/** How it was paid. */
const PAID_WORDS = `(?:${RENT_WORDS}|me|us|in|full|late|fees?|early|already|today|and|extra|more|another|rest|remaining|balance|partial(?:ly)?|part|some|now|again)`;
const RECEIVED_WORDS = `(?:${RENT_WORDS}|i|we|a|just|finally|already|got|received|collected|deposited|came|arrived|in|full|me|us|today)`;
const only = (word: string): string => `(?:[\\s,.;:!]*${word}(?![a-z\\d'’]))*[\\s,.;:!]*`;
const JUST = '(?:\\s+(?:has|just|already|finally|also))*';
const TENANT_PAYS = '(?:paid|sent|gave|deposited|transferred|venmoed|zelled)';

const RENT = [
  // Marcus paid 1450 for December.
  new RegExp(`^(?:rent\\s+)?${DAY}?\\s*${WHO}${JUST}\\s+${TENANT_PAYS}${only(PAID_WORDS)}$`),
  // Got 1450 from Marcus.
  new RegExp(`^${only(RECEIVED_WORDS)}${FROM}${only(RECEIVED_WORDS)}$`),
  // Marcus 1450, or Unit A rent 1450.
  new RegExp(`^${only(RENT_WORDS)}${MARK.who}(?!\\s*['’])${only(RENT_WORDS)}$`),
  new RegExp(`^(?=.*\\brent\\b)${only(RENT_WORDS)}$`),
  // Deposited 1450, Unit A.
  new RegExp(
    `^${DAY}?\\s*(?:(?:i|we|just)\\s+)*(?:got|received|collected|deposited)(?=.*[${MARK.who}${MARK.where}])${only(`(?:${RENT_WORDS}|${MARK.who}|from)`)}$`,
  ),
];

/** Not all of it, and nobody said how much. */
const SOME_OF_IT = /\b(?:part|partial(?:ly)?|some|extra|more|another|rest|remaining|balance|fees?)\b/;

/** Whether it says that rent came in, and nothing else. Without an amount, it has to say so in a word, and mean all of it. */
export function isRentIn(shape: string): boolean {
  if (!RENT.some((pattern) => pattern.test(shape))) return false;
  if (shape.includes(AMOUNT)) return true;
  const saysSo = /\bpaid\b/.test(shape) || (/\brent\b/.test(shape) && shape.includes(FROM));
  return saysSo && !SOME_OF_IT.test(shape);
}

/** "Rent 1450" from nobody, or only a number. */
export const isJustRent = (shape: string): boolean => new RegExp(`^${only(RENT_WORDS)}$`).test(shape);

const OWNER_PAYS = '(?:paid|pay|gave|sent|refunded|reimbursed|venmoed|zelled|transferred|付给?了?)';
const OWNER_PAID = new RegExp(
  `^(?:(?:i|we|just|${DAY})\\s+)*${OWNER_PAYS}\\s+(?:back\\s+)?(?:${AMOUNT}\\s+)?(?:back\\s+)?(?:to\\s+)?${MARK.who}(?!\\s*['’])`,
  'i',
);
export const isPaidToTenant = (shape: string): boolean => OWNER_PAID.test(shape);
/** What comes after "paid Marcus 50", such as "for mowing". */
export const afterPaidTo = (words: string): string =>
  words
    .replace(OWNER_PAID, ' ')
    .replace(new RegExp(`^[\\s,${AMOUNT}${DAY}]*(?:back\\b)?[\\s,${AMOUNT}${DAY}]*(?:for\\b)?`, 'i'), '');

const TENANT_DOES = new RegExp(
  `^${DAY}?\\s*${MARK.who}(?!\\s*['’])\\s+(?:will|can|could|may|might|would|is|has|had|says?|said|still|also|just|only|never|not|promis\\w+|wants?|plans?|needs?|should|must|owes?|br(?:ings?|ought)|asked|asks|offers?|offered|reimbursed|pays?|${TENANT_PAYS})\\b`,
);
const HOME_PAYS = new RegExp(
  `^${DAY}?\\s*${MARK.where}\\s+(?:(?:has|just|already|finally|will|can)\\s+)*(?:pays?|${TENANT_PAYS})\\b`,
);
/** The tenant does something, or money comes from them. Then it's no cost of the owner's. */
export const isTenantsDoing = (shape: string): boolean =>
  TENANT_DOES.test(shape) || HOME_PAYS.test(shape) || shape.includes(FROM);

const WHEN = `[${DAY}${LATER_DAY}${SOME_TIME}]`;
const SOON =
  '(?:(?:has|have|is|are|was|will|be|already|just|finally|wants? to|plans? to|going to|gonna)\\s+)*';
const GOING = '(?:(?:moved|moving|moves|move)\\s+(?:out|away)|left|leaves|leave|leaving|gone)';
const HOME = `(?:\\s+(?:of\\s+)?(?:the|their|his|her)\\s+(?:unit|apartment|apt|house|home|place|rental))?`;
const MOVE = new RegExp(
  `^(?:${WHEN}\\s*)?${WHO}\\s+(?:${WHEN}\\s+)?${SOON}${GOING}${HOME}(?:\\s*${WHEN})?[\\s.!]*$`,
);
const NOTICE = new RegExp(
  `^(?:${WHEN}\\s*)?${WHO}\\s+(?:(?:has|just|already|finally)\\s+)*(?:gave|sent|handed in|put in)\\s+(?:(?:me|us|his|her|their|a)\\s+)?(?:\\d+[- ]days?['’]?\\s+)?notice(?:\\s*${WHEN})?(?:[\\s,]+(?:and\\s+)?${SOON}(?:${GOING}${HOME}|out)(?:\\s+(?:on|by))?\\s*(${WHEN})?)?[\\s.!]*$`,
);
const AHEAD = /\b(?:will|wants? to|plans? to|going to|gonna|moving|moves|move|leaves|leave|leaving|notice)\b/;

export interface Move {
  /** Which mark stands for the day they go. Null when it doesn't say. */
  on: 'day' | 'laterDay' | 'someTime' | null;
  isToCome: boolean;
}

const nameOfMark = (mark: string | undefined): Move['on'] =>
  mark === DAY ? 'day' : mark === LATER_DAY ? 'laterDay' : mark === SOME_TIME ? 'someTime' : null;

/** Somebody goes, when that's all it says. The day of a notice isn't the day they go. */
export function moveIn(shape: string): Move | null {
  const notice = NOTICE.exec(shape);
  if (notice) return { on: nameOfMark(notice[1]), isToCome: true };
  if (!MOVE.test(shape)) return null;
  return { on: nameOfMark(new RegExp(WHEN).exec(shape)?.[0]), isToCome: AHEAD.test(shape) };
}

const GOES = new RegExp(
  `^(?:${WHEN}\\s*)?${WHO}\\s+(?:${WHEN}\\s+)?${SOON}(?:${GOING}|(?:gave|sent|handed in|put in) .*notice)\\b`,
);
/** Somebody goes, whatever else it says. */
export const saysMove = (shape: string): boolean => GOES.test(shape);
/** The next such day is meant, and not the last one. */
export const isMoveAhead = (shape: string): boolean => saysMove(shape) && AHEAD.test(shape);
