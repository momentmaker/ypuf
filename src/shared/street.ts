/** A street address in parts, written one way no matter who wrote it. */
export interface StreetParts {
  number: string;
  /** Such as "w" in 1107 W Monroe St. */
  direction: string;
  /** Without spaces, because "Mc Neil" and "McNeil" are the same road. */
  name: string;
  suffix: string;
  unit: string;
}

const DIRECTIONS: Record<string, string> = {
  north: 'n',
  south: 's',
  east: 'e',
  west: 'w',
  northeast: 'ne',
  northwest: 'nw',
  southeast: 'se',
  southwest: 'sw',
};

/** The post office's short form, then every other way people and appraisal districts write it. */
const SUFFIXES: Record<string, string[]> = {
  aly: ['alley'],
  ave: ['avenue', 'av'],
  bnd: ['bend', 'bn'],
  blf: ['bluff'],
  blvd: ['boulevard'],
  cir: ['circle', 'ci'],
  crk: ['creek'],
  ct: ['court', 'crt'],
  cv: ['cove'],
  cyn: ['canyon'],
  dr: ['drive'],
  gln: ['glen'],
  grv: ['grove'],
  hl: ['hill'],
  hls: ['hills'],
  holw: ['hollow'],
  hwy: ['highway', 'hy'],
  ln: ['lane'],
  lndg: ['landing'],
  loop: ['lp'],
  mdw: ['meadow'],
  mdws: ['meadows'],
  park: ['pk'],
  pass: ['ps'],
  path: ['pth'],
  pkwy: ['parkway'],
  pl: ['place'],
  plz: ['plaza'],
  pt: ['point'],
  rd: ['road'],
  rdg: ['ridge', 'rg'],
  row: [],
  run: ['rn'],
  skwy: ['skyway'],
  spur: [],
  sq: ['square'],
  st: ['street'],
  ter: ['terrace', 'terr'],
  trce: ['trace'],
  trl: ['trail', 'tr'],
  vis: ['vista'],
  vw: ['view'],
  walk: [],
  way: [],
  xing: ['crossing'],
};

const SUFFIX_OF = new Map(
  Object.entries(SUFFIXES).flatMap(([short, others]) => [short, ...others].map((form) => [form, short])),
);

const ORDINALS = [
  'first',
  'second',
  'third',
  'fourth',
  'fifth',
  'sixth',
  'seventh',
  'eighth',
  'ninth',
  'tenth',
];

const UNIT_WORDS = new Set(['unit', 'apt', 'apartment', 'suite', 'ste', 'bldg', 'building']);

const SHORT_DIRECTIONS = new Set(Object.values(DIRECTIONS));

const isDirection = (word: string | undefined) => word !== undefined && SHORT_DIRECTIONS.has(word);

/** Appraisal districts write 8th Street as "8 ST". */
function withoutOrdinal(word: string): string {
  const spelled = ORDINALS.indexOf(word);
  return spelled >= 0 ? String(spelled + 1) : word.replace(/^(\d+)(st|nd|rd|th)$/, '$1');
}

function toWords(text: string): string[] {
  return text
    .toLowerCase()
    .replaceAll('#', ' unit ')
    .replace(/['’.]/g, '')
    .replace(/[^a-z0-9]+/g, ' ')
    .trim()
    .split(' ')
    .map((word) => DIRECTIONS[word] ?? word);
}

export function readStreet(text: string): StreetParts {
  const words = toWords(text);
  const unitAt = words.findIndex((word, i) => i > 0 && UNIT_WORDS.has(word));
  const [rest, unitWords] = unitAt < 0 ? [words, []] : [words.slice(0, unitAt), words.slice(unitAt)];
  const unit = unitWords.filter((word) => !UNIT_WORDS.has(word)).join('');
  const number = /^\d/.test(rest[0] ?? '') ? (rest.shift() ?? '') : '';

  let direction = '';
  const isNamedForDirection = rest.length === 2 && SUFFIX_OF.has(rest[1] ?? '');
  if (rest.length > 1 && isDirection(rest[0]) && !isNamedForDirection) direction = rest.shift() ?? '';
  if (rest.length > 1 && isDirection(rest.at(-1))) direction ||= rest.pop() ?? '';
  const suffix = rest.length > 1 ? (SUFFIX_OF.get(rest.at(-1) ?? '') ?? '') : '';
  if (suffix) rest.pop();
  return { number, direction, name: rest.map(withoutOrdinal).join(''), suffix, unit };
}

const ROAD_LETTERS = new Set(['cr', 'fm', 'ih', 'rm', 'rr', 'sh', 'us']);

function readableWord(word: string): string {
  const small = word.toLowerCase();
  if (isDirection(small) || ROAD_LETTERS.has(small)) return word;
  if (/^\d+(st|nd|rd|th)$/.test(small)) return small;
  if (/\d/.test(word)) return word;
  return small.replace(/^(mc|\w['’])?\w/, (start) =>
    start.length > 1
      ? start.charAt(0).toUpperCase() + start.slice(1, -1) + start.slice(-1).toUpperCase()
      : start.toUpperCase(),
  );
}

/** Appraisal districts write addresses and cities in capitals. This is how a person would write one. */
export function readable(text: string): string {
  return text.split(' ').map(readableWord).join(' ');
}

/** What two ways of writing one address have in common. Several homes can share it. */
export function streetKey({ number, name }: StreetParts): string {
  return `${number} ${name}`;
}
