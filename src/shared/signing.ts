import type { Mark } from './own-papers.ts';
import { LINE_TO_FILL } from './papers/blanks.ts';
import type { Block, Paper, PaperId } from './papers/paper.ts';
import type { Moment } from './records.ts';
import { t } from './translate.ts';

/** Notices are never signed by the tenant, and the others are filled in by hand. */
export const SIGNABLE = ['renewal', 'pets', 'lease'] as const satisfies PaperId[];

export type SignablePaper = (typeof SIGNABLE)[number];
/** One of ypuf's papers, a PDF of the owner's own, or the rooms on the first day (`walk`) or on the last one. */
export const SIGNED_PAPERS = [...SIGNABLE, 'own', 'walk', 'walk_out'] as const;
export type SignedPaper = (typeof SIGNED_PAPERS)[number];

/** Which walk-through a paper is. Null for any other one. */
export function walkMoment(paper: SignedPaper | null): Moment | null {
  if (paper === 'walk') return 'in';
  return paper === 'walk_out' ? 'out' : null;
}

export const isSignable = (paper: PaperId): paper is SignablePaper =>
  (SIGNABLE as readonly PaperId[]).includes(paper);

export type SignerRole = 'Tenant' | 'Landlord';

export type SigningStatus = 'out' | 'done' | 'declined' | 'taken_back';

/** Each is x, y, x, y, and so on, in thousandths of the width of the pad. */
export type Strokes = number[][];

/** The pad is this much as high as it is wide. */
export const PAD_RATIO = 0.3;
export const MOST_STROKES = 60;
export const MOST_NUMBERS = 6000;
export const SIGNING_LIFETIME_DAYS = 30;
/** Then ypuf reminds whoever hasn't signed, once. */
export const REMIND_AFTER_DAYS = 3;
/** By then, it's time for a call from the landlord. */
export const CALL_AFTER_DAYS = 5;

/** Someone with a line to sign. */
export interface Signatory {
  name: string;
  role: SignerRole;
}

export interface Signer {
  id: string;
  name: string;
  role: SignerRole;
  email: string | null;
  signedAt: string | null;
  /** The name they typed, which doesn't have to be the one under the line. */
  typedName: string | null;
  strokes: Strokes | null;
  declinedAt: string | null;
  reason: string | null;
  /** Everyone signed, and the email with the PDF hasn't reached them yet. */
  isCopyDue: boolean;
  /** When their link last went out. Null when they have none. */
  askedAt: string | null;
  remindedAt: string | null;
  /** Where this tenant wants the deposit. Only for the landlord, and never for the other tenants. */
  newAddress: string | null;
}

export interface Signing {
  id: string;
  clusterId: string;
  propertyId: string;
  leaseId: string | null;
  paper: SignedPaper;
  title: string;
  /** Such as "Oakline house". */
  place: string;
  status: SigningStatus;
  createdAt: string;
  expiresAt: string;
  doneAt: string | null;
  /** The signed PDF. */
  fileId: string | null;
  /** Which edition of EPA's booklet about lead went along, as in src/shared/lead.ts. */
  booklet: string | null;
  signers: Signer[];
}

export interface SigningDetail extends Signing {
  /** What ypuf wrote. For the owner's own PDF, only the page at the end. */
  content: Paper;
  own: OwnSent | null;
}

/** The owner's own PDF, exactly as everyone reads it, and what each of them puts where. */
export interface OwnSent {
  fileId: string;
  marks: Mark[];
}

/** What a line to sign shows. */
export type SignedLine = Pick<Signer, 'name' | 'signedAt' | 'typedName' | 'strokes'> & {
  /** As on the paper, such as "Tenant". */
  role: string;
};

/** What somebody with a link gets to see. */
export interface PaperToSign {
  title: string;
  content: Paper;
  /** What each of them puts where on the owner's own PDF. Null when ypuf wrote the paper. */
  marks: Mark[] | null;
  status: SigningStatus | 'expired';
  /** Who asks for it, and where to write to. */
  from: string;
  contact: string;
  state: string;
  zip: string;
  expiresAt: string;
  me: { name: string; role: SignerRole; signedAt: string | null };
  /** Landlords sign last. */
  isMyTurn: boolean;
  /** The edition of EPA's booklet about lead that they have to open before they sign. */
  booklet: string | null;
  /** A tenant can write down what a walk-through misses before they sign. Null when there is nothing to add. */
  walk: Moment | null;
  /** Nobody knows yet where their deposit goes. */
  asksAddress: boolean;
  signers: SignedLine[];
}

type Turn = Pick<Signer, 'role' | 'signedAt'>;

/** Tenants sign in any order, and landlords after all of them, so that nothing is final before a landlord says so. */
export const isTurnOf = (signer: Turn, all: readonly Turn[]): boolean =>
  signer.signedAt === null &&
  (signer.role === 'Tenant' || all.every(({ role, signedAt }) => role === 'Landlord' || signedAt !== null));

export const hasEveryone = (signers: readonly Turn[]): boolean =>
  signers.every(({ signedAt }) => signedAt !== null);

const linesIn = (text: string): number => [...text.matchAll(LINE_TO_FILL)].length;
const sum = (counts: number[]): number => counts.reduce((all, count) => all + count, 0);

const openIn = (block: Block): number => {
  switch (block.kind) {
    case 'text':
      return linesIn(block.text);
    case 'list':
      return sum(block.items.map(linesIn));
    case 'facts':
      return block.rows.filter(([, value]) => value.trim() === '').length;
    case 'boxes': {
      const ticked = block.items.filter(({ isTicked }) => isTicked);
      return ticked.length === 0 ? 1 : sum(ticked.map(({ text }) => linesIn(text)));
    }
    case 'room':
      return 1;
    case 'signatures':
      return block.people.filter(({ name }) => name === '').length;
    default:
      return 0;
  }
};

/** How many places are still empty. Nobody can write on a screen, so there may be none. */
export const openPlaces = ({ blocks }: Paper): number => sum(blocks.map(openIn));

/** Each signature is found by the name under its line, so two people can't have the same one. */
export const hasNamesakes = ({ blocks }: Paper): boolean =>
  blocks.some(
    (block) =>
      block.kind === 'signatures' &&
      new Set(block.people.map(({ name }) => name.trim().toLowerCase())).size < block.people.length,
  );

/** What somebody added stands right above the signatures, under their name. */
export function withNotes(paper: Paper, signers: readonly { name: string; note: string | null }[]): Paper {
  const added = signers.flatMap(({ name, note }): Block[] =>
    note === null
      ? []
      : [
          { kind: 'heading', text: `Added by ${name}` },
          { kind: 'text', text: note },
        ],
  );
  const at = paper.blocks.findLastIndex(({ kind }) => kind === 'signatures');
  return { ...paper, blocks: paper.blocks.toSpliced(at, 0, ...added) };
}

/** Everyone with a line to sign, once, in the order of the paper. */
export function signersOf({ blocks }: Paper): Signatory[] {
  const people = blocks.flatMap((block) => (block.kind === 'signatures' ? block.people : []));
  const seen = new Set<string>();
  return people.flatMap(({ name, role }) => {
    const key = `${role} ${name.toLowerCase()}`;
    if (seen.has(key)) return [];
    seen.add(key);
    return [{ name, role: role as SignerRole }];
  });
}

/** Change it with the words below. It says which ones somebody agreed to. */
export const CONSENT_VERSION = '2026-12-26';

interface Asker {
  from: string;
  contact: string;
  hasBooklet: boolean;
}

/** What someone agrees to before they sign. The federal law on electronic signatures wants these points in it. */
export const consentPoints = ({ from, contact, hasBooklet }: Asker): string[] => [
  t`You sign on this screen instead of on paper, and it counts the same.`,
  t`You don’t have to. To sign on paper, or to get a paper copy later for free, write to ${from} at ${contact}.`,
  ...(hasBooklet
    ? [t`You got the booklet about lead as a PDF, and you could open it. You can have it on paper, too.`]
    : []),
  t`You can change your mind until you tap “Sign”. Just tell ${from}, and you sign on paper instead.`,
  t`You need something that opens websites and PDFs, and your email address. The signed paper comes there, so keep it.`,
  t`This is only for this one paper.`,
];
