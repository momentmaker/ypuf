import { daysBetween, longDate } from '../dates.ts';
import { dayOf, listOf } from '../format.ts';
import { dollars, fromCents, toCents } from '../money.ts';
import { DETAIL_WORDS, type Notice, WAY_WORDS } from '../notices.ts';
import {
  depositSums,
  noticeFor,
  PROOF_PARTS,
  type Proof,
  type ProofCase,
  type ProofPart,
  type ProofRoom,
} from '../proof.ts';
import type { FileRecord, Message } from '../records.ts';
import { type LateRent, lateBefore } from '../rent-history.ts';
import { HOME_TIME_ZONE } from '../report.ts';
import { plural, writeIn } from '../translate.ts';
import type { Contents } from './bind.ts';
import type { Block, Paper, PdfPaper, Side } from './paper.ts';

type Row = [string, string];

const money = (cents: number): string => dollars(fromCents(cents));
const facts = (rows: (Row | false)[]): Block => ({
  kind: 'facts',
  rows: rows.filter((row): row is Row => row !== false),
});
const text = (words: string): Block => ({ kind: 'text', text: words });
const heading = (words: string): Block => ({ kind: 'heading', text: words });

/** Such as "4:30 PM". */
function clock(time: string): string {
  const [hours = 0, minutes = 0] = time.split(':').map(Number);
  return `${hours % 12 || 12}:${String(minutes).padStart(2, '0')} ${hours < 12 ? 'AM' : 'PM'}`;
}

const givenWords = ({ givenOn, givenAt }: Notice): string =>
  givenAt === null ? longDate(givenOn) : `${longDate(givenOn)}, ${clock(givenAt)}`;

const lateWords = (late: readonly LateRent[]): string =>
  late
    .map(({ dueOn, paidOn, daysLate }) =>
      paidOn === null
        ? `Rent of ${longDate(dueOn)}: not paid in full`
        : `Rent of ${longDate(dueOn)}: ${plural(daysLate, 'day')} late`,
    )
    .join('\n');

const noticeRows = (notice: Notice | undefined): (Row | false)[] =>
  notice === undefined
    ? []
    : [
        ['Notice', notice.title],
        ['They got it on', givenWords(notice)],
        ['How', [WAY_WORDS[notice.how], notice.details].filter(Boolean).join('. ')],
        notice.leaveBy !== null && ['It gave them until', longDate(notice.leaveBy)],
      ];

/** What the petition in an eviction case asks for, Rule 510.6(a) of the Texas Rules of Civil Procedure. */
function rentRows(proof: Proof): (Row | false)[] {
  const { history, today } = proof;
  const { unpaidCents, unpaidSince, countFrom } = history;
  const notice = noticeFor(proof, 'rent');
  const before = lateBefore(history, notice?.givenOn ?? today);
  const month = notice ? 'the month of the notice' : 'this month';
  return [
    [`Rent due and unpaid on ${longDate(today)}`, money(unpaidCents)],
    unpaidSince !== null && ['Unpaid since', longDate(unpaidSince)],
    [
      `Rent that was late before ${month}`,
      before.length === 0 ? `None since ${longDate(countFrom)}, when these books begin` : lateWords(before),
    ],
  ];
}

function depositRows({ deposit, movedOutOn }: Proof): (Row | false)[] {
  if (deposit === null) return [];
  const { kept, returned } = depositSums(deposit);
  const { settledOn } = deposit;
  return [
    ['Deposit', dollars(deposit.amount)],
    movedOutOn !== null && ['They moved out on', longDate(movedOutOn)],
    settledOn !== null && ['Kept', dollars(kept)],
    settledOn !== null && ['Returned', dollars(returned)],
    settledOn !== null && [
      'Settled on',
      movedOutOn === null
        ? longDate(settledOn)
        : `${longDate(settledOn)}, ${plural(daysBetween(movedOutOn, settledOn), 'day')} after they moved out`,
    ],
  ];
}

const CASE_ROWS: Record<ProofCase, (proof: Proof) => (Row | false)[]> = {
  rent: (proof) => [...rentRows(proof), ...noticeRows(noticeFor(proof, 'rent'))],
  leaving: (proof) => noticeRows(noticeFor(proof, 'leaving')),
  deposit: depositRows,
};

/** What the records say about what the case is about, in English. */
export const caseFacts = (proof: Proof, about: ProofCase): Row[] =>
  writeIn(null, () => CASE_ROWS[about](proof).filter((row): row is Row => row !== false));

/** The first page. Only facts from the records, and nothing about who is right. */
export const coverPaper = (
  proof: Proof,
  about: ProofCase,
  contents: readonly Contents[],
  hasMarks: boolean,
): Paper =>
  writeIn(null, () => {
    const [first] = proof.leases;
    // A renewal can be signed before it starts.
    const last = proof.leases.findLast(({ startsOn }) => startsOn <= proof.today) ?? first;
    const said = caseFacts(proof, about);
    return {
      title: 'Records of a tenancy',
      blocks: [
        facts([
          ['The home', proof.address],
          ['Landlord', listOf(proof.landlords)],
          ['Tenants', listOf(proof.tenants.map(({ name }) => name))],
          first !== undefined && ['First day of the lease', longDate(first.startsOn)],
          last !== undefined && [
            'It ends on',
            last.endsOn === null ? 'No last day, month to month' : longDate(last.endsOn),
          ],
          last !== undefined && ['Rent a month', dollars(last.rent)],
        ]),
        ...(said.length === 0 ? [] : [heading('What the records say'), facts(said)]),
        heading('What is in here'),
        {
          kind: 'table',
          head: ['Exhibit', 'Page'],
          rows: contents.map(({ letter, title, page }) => [`${letter}. ${title}`, String(page)]),
        },
        text(
          `Put together from the landlord’s records in ypuf on ${longDate(proof.today)}.${hasMarks ? ' [?] stands for a symbol that this file can’t show, such as a smiley.' : ''}`,
        ),
      ],
    };
  });

const LINE_WORDS = { rent: 'Rent', payment: 'Payment', credit: 'Credit' } as const;
const CHARGE_WORDS = { late_fee: 'Late fee', charge: 'Charge' } as const;
const withNote = (what: string, note: string | null): string => (note === null ? what : `${what}. ${note}`);

export const rentPaper = ({ history, charges, today }: Proof): Paper =>
  writeIn(null, () => ({
    title: 'Rent, line by line',
    blocks: [
      text(
        `Rent alone, without fees, since ${longDate(history.countFrom)}. Whatever they paid counts toward the rent first.`,
      ),
      {
        kind: 'table',
        head: ['Date', 'What', 'Due', 'Paid', 'Still open'],
        shares: [0.24, 0.34, 0.14, 0.14, 0.14],
        rows: history.lines.map(({ on, what, cents, note, balanceCents }) => [
          longDate(on),
          withNote(LINE_WORDS[what], note),
          what === 'rent' ? money(cents) : '',
          what === 'rent' ? '' : money(cents),
          money(balanceCents),
        ]),
      },
      facts([[`Rent due and unpaid on ${longDate(today)}`, money(history.unpaidCents)]]),
      ...(charges.length === 0
        ? []
        : [
            heading('Other charges'),
            text('These are not part of the rent above.'),
            {
              kind: 'table' as const,
              head: ['Date', 'What', 'Amount'],
              rows: charges.map(({ on, what, amount, note }) => [
                longDate(on),
                withNote(CHARGE_WORDS[what], note),
                dollars(amount),
              ]),
            },
          ]),
    ],
  }));

/** Where the lines start that the owner fills in by hand. Here they are filled in from the records. */
const BY_HAND = 'How it was delivered';

function wordsOf({ blocks }: Paper): Block[] {
  const end = blocks.findIndex((block) => block.kind === 'heading' && block.text === BY_HAND);
  return end === -1 ? blocks : blocks.slice(0, end);
}

export const noticePaper = (notice: Notice): Paper =>
  writeIn(null, () => {
    const { title, paper, leaveBy, how, details, givenBy } = notice;
    return {
      title,
      blocks: [
        heading('How they got it'),
        facts([
          ['When', givenWords(notice)],
          ['How', WAY_WORDS[how]],
          details !== null && [DETAIL_WORDS[how], details],
          givenBy !== null && ['Given by', givenBy],
          leaveBy !== null && ['It gave them until', longDate(leaveBy)],
        ]),
        ...(paper === null ? [] : [heading('What it says'), ...wordsOf(paper)]),
      ],
    };
  });

const wayOf = ({ sentBy, isText, to, phones }: Message): string => {
  if (isText) return `Text to ${listOf(phones.map(({ name, phone }) => `${name}, ${phone}`))}`;
  return sentBy === 'email' ? `Email to ${listOf(to)}` : 'Sent by the landlord themselves';
};

const sentWords = (sentAt: string): string =>
  `${longDate(dayOf(sentAt, HOME_TIME_ZONE))}, ${new Date(sentAt).toLocaleTimeString('en-US', {
    timeZone: HOME_TIME_ZONE,
    hour: 'numeric',
    minute: '2-digit',
  })}`;

export const messagesPaper = ({ messages }: Proof): Paper =>
  writeIn(null, () => ({
    title: 'Messages to the tenants',
    blocks: messages.flatMap((message): Block[] => [
      heading(message.subject),
      facts([
        ['Sent', message.sentAt === null ? '' : sentWords(message.sentAt)],
        ['How', wayOf(message)],
      ]),
      ...message.body.split(/\n{2,}/).map(text),
    ]),
  }));

const sideOf = (title: string, { note, photos }: ProofRoom['in']): Side => ({
  title,
  text: note ?? (photos.length === 0 ? 'Nothing noted' : ''),
  photos,
});

export const roomsPaper = ({ rooms }: Proof): PdfPaper => ({
  title: 'The rooms, before and after',
  blocks: rooms.flatMap(({ room, in: before, out: after }) => [
    heading(room),
    {
      kind: 'sides' as const,
      about: room,
      sides: [sideOf('When they moved in', before), sideOf('When they moved out', after)],
    },
  ]),
});

export const depositPaper = (proof: Proof): Paper =>
  writeIn(null, () => {
    const { deposit } = proof;
    return {
      title: 'The deposit',
      blocks: [
        facts([
          ...depositRows(proof),
          deposit !== null &&
            deposit.forwardingAddress !== null && ['Their new address', deposit.forwardingAddress],
        ]),
        ...(deposit === null || deposit.deductions.length === 0
          ? []
          : [
              heading('What was kept, and why'),
              {
                kind: 'table' as const,
                head: ['What', 'Amount'],
                rows: [
                  ...deposit.deductions.map(({ what, amount }) => [what, dollars(amount)]),
                  [
                    'Together',
                    money(deposit.deductions.reduce((sum, { amount }) => sum + toCents(amount), 0)),
                  ],
                ],
              },
            ]),
      ],
    };
  });

export const repairsPaper = ({ repairs }: Proof): Paper =>
  writeIn(null, () => ({
    title: 'Repairs while they lived there',
    blocks: [
      {
        kind: 'table',
        head: ['Reported on', 'What', 'By whom', 'Fixed on'],
        rows: repairs.map(({ title, reportedOn, reportedBy, doneOn, vendor }) => [
          longDate(reportedOn),
          title,
          reportedBy ?? '',
          doneOn === null
            ? 'Not yet'
            : [longDate(doneOn), vendor && `by ${vendor}`].filter(Boolean).join(', '),
        ]),
      },
    ],
  }));

export type ProofSource =
  | { kind: 'paper'; paper: PdfPaper }
  | { kind: 'file'; file: Pick<FileRecord, 'id' | 'name' | 'contentType'> };

/** One exhibit before it is drawn. */
export interface ProofExhibit {
  part: ProofPart;
  title: string;
  sources: ProofSource[];
}

const paperSource = (paper: PdfPaper): ProofSource => ({ kind: 'paper', paper });
const fileSource = (file: Extract<ProofSource, { kind: 'file' }>['file']): ProofSource => ({
  kind: 'file',
  file,
});
const onePaper = (part: ProofPart, paper: PdfPaper): ProofExhibit[] => [
  { part, title: paper.title, sources: [paperSource(paper)] },
];

/** Each PDF by its name, and photos of a paper lease together. */
function leaseExhibits(files: Proof['files']): ProofExhibit[] {
  const isPhoto = ({ contentType }: Proof['files'][number]) => contentType.startsWith('image/');
  const photos = files.filter(isPhoto);
  return [
    ...files
      .filter((file) => !isPhoto(file))
      .map((file) => ({
        part: 'lease' as const,
        title: file.name.replace(/\.pdf$/i, ''),
        sources: [fileSource(file)],
      })),
    ...(photos.length === 0
      ? []
      : [{ part: 'lease' as const, title: 'Papers, in photos', sources: photos.map(fileSource) }]),
  ];
}

const PART_EXHIBITS: Record<ProofPart, (proof: Proof) => ProofExhibit[]> = {
  lease: ({ files }) => leaseExhibits(files),
  rent: (proof) => (proof.history.lines.length === 0 ? [] : onePaper('rent', rentPaper(proof))),
  notices: ({ notices }) =>
    // Oldest first, like everything else in there.
    notices.toReversed().map((notice) => ({
      part: 'notices',
      title: notice.title,
      sources: [paperSource(noticePaper(notice)), ...notice.files.map(fileSource)],
    })),
  messages: (proof) => (proof.messages.length === 0 ? [] : onePaper('messages', messagesPaper(proof))),
  rooms: (proof) => (proof.rooms.length === 0 ? [] : onePaper('rooms', roomsPaper(proof))),
  deposit: (proof) => (proof.deposit === null ? [] : onePaper('deposit', depositPaper(proof))),
  repairs: (proof) => (proof.repairs.length === 0 ? [] : onePaper('repairs', repairsPaper(proof))),
};

/** What goes into the PDF behind the first page, in order. A part without records leaves nothing behind. */
export const exhibitsFor = (
  proof: Proof,
  parts: ReadonlySet<ProofPart>,
  fileIds: ReadonlySet<string>,
): ProofExhibit[] =>
  PROOF_PARTS.filter((part) => parts.has(part)).flatMap((part) =>
    PART_EXHIBITS[part]({ ...proof, files: proof.files.filter(({ id }) => fileIds.has(id)) }),
  );
