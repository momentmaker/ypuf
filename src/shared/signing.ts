import { LINE_TO_FILL } from './papers/blanks.ts';
import type { Block, Paper, PaperId } from './papers/paper.ts';
import { t } from './translate.ts';

/** Notices are never signed by the tenant, and the others are filled in by hand. */
export const SIGNABLE = ['renewal', 'pets', 'lease'] as const satisfies PaperId[];

export type SignablePaper = (typeof SIGNABLE)[number];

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
}

export interface Signing {
  id: string;
  clusterId: string;
  propertyId: string;
  leaseId: string | null;
  paper: SignablePaper;
  title: string;
  /** Such as "Oakline house". */
  place: string;
  status: SigningStatus;
  createdAt: string;
  expiresAt: string;
  doneAt: string | null;
  /** The signed PDF. */
  fileId: string | null;
  signers: Signer[];
}

export interface SigningDetail extends Signing {
  content: Paper;
}

/** What a line to sign shows. */
export type SignedLine = Pick<Signer, 'name' | 'role' | 'signedAt' | 'typedName' | 'strokes'>;

/** What somebody with a link gets to see. */
export interface PaperToSign {
  title: string;
  content: Paper;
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
  signers: SignedLine[];
}

type Turn = Pick<Signer, 'role' | 'signedAt'>;

/** Tenants sign in any order, and landlords after all of them, so that nothing is final before a landlord says so. */
export const isTurnOf = (signer: Turn, all: readonly Turn[]): boolean =>
  signer.signedAt === null &&
  (signer.role === 'Tenant' || all.every(({ role, signedAt }) => role === 'Landlord' || signedAt !== null));

export const hasEveryone = (signers: readonly Turn[]): boolean =>
  signers.every(({ signedAt }) => signedAt !== null);

const isOpenBlock = (block: Block): boolean => {
  switch (block.kind) {
    case 'text':
      return block.text.search(LINE_TO_FILL) !== -1;
    case 'facts':
      return block.rows.some(([, value]) => value.trim() === '');
    case 'boxes':
      return block.items.every(({ isTicked }) => !isTicked);
    case 'room':
      return true;
    case 'signatures':
      return block.people.some(({ name }) => name === '');
    default:
      return false;
  }
};

/** How many places are still empty. Nobody can write on a screen, so there may be none. */
export const openPlaces = ({ blocks }: Paper): number => blocks.filter(isOpenBlock).length;

/** Everyone with a line to sign, once, in the order of the paper. */
export function signersOf({ blocks }: Paper): { name: string; role: SignerRole }[] {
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
export const CONSENT_VERSION = '2026-12-25';

/** What someone agrees to before they sign. The federal law on electronic signatures wants these points in it. */
export const consentPoints = (from: string, contact: string): string[] => [
  t`You sign on this screen instead of on paper, and it counts the same.`,
  t`You don’t have to. To sign on paper, or to get a paper copy later for free, write to ${from} at ${contact}.`,
  t`You can still change your mind until you tap “Sign”.`,
  t`You need something that opens websites and PDFs, and your email address. The signed paper comes there, so keep it.`,
  t`This is only for this one paper.`,
];
