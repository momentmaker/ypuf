import { longDate } from './dates.ts';
import { fromCents, toCents } from './money.ts';
import { canFileFrom, type Notice, noticeProblems } from './notices.ts';
import type { PaperPhoto } from './papers/paper.ts';
import type { Deduction, FileRecord, Message, Tenant } from './records.ts';
import { lateBefore, type RentHistory } from './rent-history.ts';
import type { SignedPaper } from './signing.ts';
import { t } from './translate.ts';

/** What the case is about. It decides what goes into the folder at first. */
export const PROOF_CASES = ['rent', 'leaving', 'deposit'] as const;
export type ProofCase = (typeof PROOF_CASES)[number];

/** In the order that they come in the folder. */
export const PROOF_PARTS = ['lease', 'rent', 'notices', 'messages', 'rooms', 'deposit', 'repairs'] as const;
export type ProofPart = (typeof PROOF_PARTS)[number];

export const USUAL_PARTS: Record<ProofCase, readonly ProofPart[]> = {
  rent: ['lease', 'rent', 'notices', 'messages'],
  leaving: ['lease', 'notices', 'messages'],
  deposit: ['lease', 'messages', 'rooms', 'deposit'],
};

export interface ProofFile
  extends Pick<FileRecord, 'id' | 'name' | 'kind' | 'contentType' | 'sizeBytes' | 'createdAt'> {
  /** Which paper it is, when everybody signed it in ypuf. */
  signed: SignedPaper | null;
}

export interface ProofRoom {
  room: string;
  in: { note: string | null; photos: PaperPhoto[] };
  out: { note: string | null; photos: PaperPhoto[] };
}

export interface ProofRepair {
  title: string;
  reportedOn: string;
  reportedBy: string | null;
  doneOn: string | null;
  vendor: string | null;
}

/** Everything in the records about one tenancy, from the first lease to the last renewal. */
export interface Proof {
  /** The newest one. */
  leaseId: string;
  clusterId: string;
  propertyId: string;
  state: string;
  /** Such as "Fourth Street, Unit B". */
  place: string;
  address: string;
  landlords: string[];
  /** When nobody is on record as the owner, the landlord is whoever is signed in. */
  hasOwners: boolean;
  tenants: Tenant[];
  /** Oldest first. */
  leases: { id: string; startsOn: string; endsOn: string | null; rent: string }[];
  movedOutOn: string | null;
  today: string;
  history: RentHistory;
  /** Late fees and other charges, which an eviction case can't ask for. */
  charges: { on: string; what: 'late_fee' | 'charge'; amount: string; note: string | null }[];
  /** Newest first. */
  notices: Notice[];
  /** Only what was sent, oldest first. */
  messages: Message[];
  rooms: ProofRoom[];
  deposit: {
    amount: string;
    settledOn: string | null;
    deductions: Deduction[];
    /** The PDF never says which one, because the other side gets a copy of it. */
    hasNewAddress: boolean;
  } | null;
  /** Reported while they lived there, oldest first. */
  repairs: ProofRepair[];
  files: ProofFile[];
}

/** Property Code 24.004 and Rule 510.6(e). */
const MOST_RENT_CENTS = 20_000 * 100;

/** The one that the case is about. For rent, that is one they got after the rent that's open now was due. */
export const noticeFor = (
  { notices, history }: Pick<Proof, 'notices' | 'history'>,
  about: ProofCase,
): Notice | undefined =>
  notices.find(
    ({ isOver, givenOn }) => !isOver && (about !== 'rent' || givenOn >= (history.unpaidSince ?? '')),
  );

/** Something to look at before going to court. `part` is where it's fixed, on the page of that lease. */
export interface ProofGap {
  part: ProofPart | 'owners';
  leaseId: string;
  text: string;
}

/** The one that counts today. A renewal can be signed long before it starts. */
export const leaseNow = ({
  leases,
  today,
}: Pick<Proof, 'leases' | 'today'>): Proof['leases'][number] | undefined =>
  leases.findLast(({ startsOn }) => startsOn <= today) ?? leases[0];

/** What the law says about notices is only in ypuf for Texas. */
export const isInTexas = ({ state }: Pick<Proof, 'state'>): boolean => state === 'TX';

export function proofGaps(proof: Proof, about: ProofCase): ProofGap[] {
  const { files, notices, history, charges, rooms, deposit, movedOutOn, today, hasOwners } = proof;
  const inTexas = isInTexas(proof);
  const notice = noticeFor(proof, about);
  const gaps: [boolean, ProofGap['part'], string][] = [
    [
      !hasOwners,
      'owners',
      t`Nobody is on record as the owner, so the PDF says that ${proof.landlords.join(t`, `)} is the landlord. If that’s wrong, add the owner first.`,
    ],
    [files.length === 0, 'lease', t`There’s no lease here. Add the signed one to the lease page.`],
  ];
  if (about !== 'deposit') {
    gaps.push(
      [notices.length === 0, 'notices', t`No notice is noted. The court asks when and how they got it.`],
      [
        about === 'rent' && notices.length > 0 && notice === undefined && history.unpaidSince !== null,
        'notices',
        t`No notice is about the rent that’s open now. That calls for a new one.`,
      ],
      [
        about === 'leaving' && notices.length > 0 && notice === undefined,
        'notices',
        t`The last notice is over, because they paid or you renewed the lease after it. This calls for a new one.`,
      ],
    );
    if (notice) {
      const from = canFileFrom(notice);
      gaps.push(
        [
          notice.leaveBy === null,
          'notices',
          t`ypuf doesn’t know how many days the notice gives them. Look at the paper before you file.`,
        ],
        [
          inTexas && today < from,
          'notices',
          t`Their time isn’t over yet. The first day to file is ${longDate(from)}.`,
        ],
        [
          notice.files.length === 0,
          'notices',
          t`There’s no photo of the notice. Add one of the signed paper, and one of how they got it.`,
        ],
        [
          inTexas &&
            about === 'rent' &&
            notice.kind === 'vacate' &&
            lateBefore(history, notice.givenOn).length === 0,
          'notices',
          t`They were never late before, as far as these books know. Then the law wants a notice to pay rent or vacate, and this one doesn’t let them pay.`,
        ],
        ...noticeProblems(notice).map((text): [boolean, ProofGap['part'], string] => [
          inTexas,
          'notices',
          text,
        ]),
      );
    }
  }
  if (about === 'rent') {
    gaps.push(
      [history.unpaidCents === 0 && charges.length === 0, 'rent', t`No rent is open in your books.`],
      [
        history.unpaidCents === 0 && charges.length > 0,
        'rent',
        t`No rent is open in your books. A charge doesn’t count as rent here, not even one for a part of a month.`,
      ],
      [
        inTexas && history.unpaidCents > MOST_RENT_CENTS,
        'rent',
        t`The justice court only takes up to $20,000 of rent. Ask a lawyer.`,
      ],
    );
  }
  if (about === 'deposit') {
    gaps.push(
      [movedOutOn === null, 'deposit', t`They still live there, as far as these books know.`],
      [
        deposit !== null && movedOutOn !== null && deposit.settledOn === null,
        'deposit',
        t`The deposit isn’t settled. Say what you keep and why on the lease page.`,
      ],
      [
        !rooms.some((room) => room.in.photos.length > 0),
        'rooms',
        t`There are no photos from the day they moved in.`,
      ],
      [
        !rooms.some((room) => room.out.photos.length > 0),
        'rooms',
        t`There are no photos from the day they left. You have to show why you kept something.`,
      ],
    );
  }
  const usual = leaseNow(proof)?.id ?? proof.leaseId;
  const placeOf = (part: ProofGap['part']): string => {
    if (part === 'notices' && notice) return notice.leaseId;
    return part === 'deposit' || part === 'rooms' ? proof.leaseId : usual;
  };
  return gaps.flatMap(([isGap, part, text]) => (isGap ? [{ part, leaseId: placeOf(part), text }] : []));
}

/** What was kept, and what went back. */
export function depositSums({ amount, deductions }: NonNullable<Proof['deposit']>): {
  kept: string;
  returned: string;
} {
  const kept = deductions.reduce((sum, one) => sum + toCents(one.amount), 0);
  return { kept: fromCents(kept), returned: fromCents(Math.max(0, toCents(amount) - kept)) };
}
