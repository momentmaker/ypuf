import type { Tenant } from '../records.ts';
import { t } from '../translate.ts';

export const PAPER_IDS = [
  'application',
  'rental_history',
  'lease',
  'pets',
  'guaranty',
  'condition',
  'renewal',
  'pay_or_vacate',
  'vacate',
] as const;

export type PaperId = (typeof PAPER_IDS)[number];

export interface Box {
  text: string;
  isTicked: boolean;
}

/** A photo in ypuf, by its id. `words` say when it was taken, unless the paper says it for all of them. */
export interface PaperPhoto {
  id: string;
  words: string;
}

export type Block =
  | { kind: 'heading'; text: string }
  | { kind: 'text'; text: string }
  /** The law wants these words to stand out, so they are bold and underlined. */
  | { kind: 'legal'; text: string }
  | { kind: 'list'; items: string[] }
  | { kind: 'boxes'; items: Box[] }
  /** An empty value is a line to write on. */
  | { kind: 'facts'; rows: [label: string, value: string][] }
  /** `shares` say how much of the width each column gets in a PDF. */
  | { kind: 'table'; head: string[]; rows: string[][]; shares?: number[] }
  /** Empty lines to write on. */
  | { kind: 'room'; lines: number }
  | { kind: 'photos'; room: string; photos: PaperPhoto[] }
  | { kind: 'signatures'; people: { name: string; role: string }[] }
  /** Starts a new sheet. */
  | { kind: 'page'; title: string };

export interface Paper {
  title: string;
  blocks: Block[];
}

/** Two columns, to compare them. Only in a PDF. */
export interface Sides {
  kind: 'sides';
  /** Such as "Kitchen", to say it again on the next page. */
  about: string;
  sides: [Side, Side];
}

export interface Side {
  title: string;
  text: string;
  photos: PaperPhoto[];
}

/** One that ypuf only draws as a PDF, and never shows on the screen. */
export interface PdfPaper {
  title: string;
  blocks: (Block | Sides)[];
}

export type Answers = Readonly<Record<string, string>>;

/** What ypuf knows already. Empty text and null when it doesn't. */
export interface PaperFacts {
  today: string;
  /** Who rents it out: the owners on record, or else whoever asks. */
  landlords: string[];
  /** Only who is on record. Empty when nobody is. */
  owners: string[];
  landlordEmail: string;
  address: string;
  yearBuilt: number | null;
  /** How many rentals at the address are in ypuf. */
  unitCount: number;
  /** Up to four homes in the building. Null when ypuf can't tell, such as for a condo. */
  isSmallBuilding: boolean | null;
  bedrooms: number | null;
  bathrooms: number | null;
  tenants: Tenant[];
  lease: {
    startsOn: string;
    endsOn: string | null;
    rent: string;
    dueDay: number;
    graceDays: number;
    deposit: string;
    /** Rent alone, without fees and charges. */
    unpaidRent: string;
    unpaidSince: string | null;
  } | null;
  /** What the owner answers every time, by the id of the question. */
  saved: Answers;
  /** From the house book, in English. */
  appliances: string[];
  /** What the move-in walk in ypuf says. */
  rooms: { room: string; in: string; out: string }[];
}

export interface Question {
  id: string;
  label: string;
  hint?: string;
  type: 'text' | 'long' | 'date' | 'amount' | 'number' | 'choice';
  options?: { id: string; label: string }[];
  /** For a number. */
  least?: number;
  most?: number;
  /** What it starts with. */
  usual: string;
  /** The same for every tenant, so an owner can answer it once for all of them. */
  isForAll?: true;
}

/** Something to know before using a paper, and the law that says so. */
export interface Tip {
  text: string;
  cite?: string;
  url?: string;
}

export interface PaperForm {
  title: string;
  about: string;
  /** When in a tenancy it's needed. */
  when: 'before' | 'moving_in' | 'staying' | 'trouble';
  /** `typed` is for one that only makes sense after another. */
  questions: (facts: PaperFacts, typed?: Answers) => Question[];
  tips: Tip[];
  /** What in the answers goes past what the law allows, as far as ypuf can tell. */
  problems?: (answers: Answers) => string[];
  /** Always in English. */
  write: (answers: Answers, facts: PaperFacts) => Paper;
}

/** Printed to fill in by hand, so nothing is decided for them. */
export const isEmptyForm = ({ address }: PaperFacts): boolean => address === '';

export const BLANK = '______________';

export const orBlank = (value: string | undefined): string => value?.trim() || BLANK;

/** With room for a name or an address written by hand. */
export const orLongBlank = (value: string | undefined): string => value?.trim() || BLANK.repeat(2);

/** "Dana Ruiz, Lee Park and Kim" as three names. */
export const namesIn = (typed: string | undefined): string[] =>
  (typed ?? '')
    .split(/\s*[,;\n]\s*(?:and\s+|&\s*)?|\s+and\s+|\s+&\s+/i)
    .map((name) => name.trim())
    .filter(Boolean);

export const linesIn = (typed: string | undefined): string[] =>
  (typed ?? '')
    .split('\n')
    .map((line) => line.trim())
    .filter(Boolean);

const TEXAS_LAW = 'https://statutes.capitol.texas.gov/Docs/PR/htm';

/** Such as "92.024". */
export const texasLaw = (section: string): Pick<Tip, 'cite' | 'url'> => ({
  cite: t`Texas Property Code ${section}`,
  url: `${TEXAS_LAW}/PR.${section.split('.')[0]}.htm#${section}`,
});

/** Room for two when nobody said who, because most leases have one or two. */
export const signers = (names: string[], role: string): { name: string; role: string }[] =>
  names.length > 0
    ? names.map((name) => ({ name, role }))
    : [
        { name: '', role },
        { name: '', role },
      ];
