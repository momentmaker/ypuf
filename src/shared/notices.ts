import { daysAfter, longDate } from './dates.ts';
import type { Paper } from './papers/paper.ts';
import { lastDayOfNotice } from './papers/texas-days.ts';
import type { FileRecord } from './records.ts';
import { t } from './translate.ts';

/** The first two are papers that ypuf writes. */
export const NOTICE_KINDS = ['pay_or_vacate', 'vacate', 'other'] as const;
export type NoticeKind = (typeof NOTICE_KINDS)[number];

export const WRITTEN_NOTICES = ['pay_or_vacate', 'vacate'] as const satisfies NoticeKind[];
export type WrittenNotice = (typeof WRITTEN_NOTICES)[number];

export const isWrittenNotice = (paper: string): paper is WrittenNotice =>
  (WRITTEN_NOTICES as readonly string[]).includes(paper);

/** The ways in Texas Property Code 24.005(f-3), and one for everything else. */
export const NOTICE_WAYS = ['hand', 'inside', 'mail', 'email', 'other'] as const;
export type NoticeWay = (typeof NOTICE_WAYS)[number];

/** In English, for the judge. */
export const WAY_WORDS: Record<NoticeWay, string> = {
  hand: 'Handed to a tenant who is 16 or older',
  inside: 'Left inside the home, in plain sight',
  mail: 'Mailed, or sent with a delivery service',
  email: 'Emailed, as agreed in writing',
  other: 'Another way',
};

/** What a judge asks next, in English. */
export const DETAIL_WORDS: Record<NoticeWay, string> = {
  hand: 'Who took it, and where',
  inside: 'Where',
  mail: 'Tracking number',
  email: 'From and to',
  other: 'What happened',
};

export interface Notice {
  id: string;
  leaseId: string;
  kind: NoticeKind;
  title: string;
  /** Null for one that ypuf didn't write. */
  paper: Paper | null;
  /** The last day that it gives them. */
  leaveBy: string | null;
  givenOn: string;
  /** Such as "16:30". */
  givenAt: string | null;
  how: NoticeWay;
  details: string | null;
  givenBy: string | null;
  /** Photos and scans of it. */
  files: Pick<FileRecord, 'id' | 'name' | 'contentType'>[];
  /** They paid the rent that it was about, or the owner renewed the lease after it. */
  isOver: boolean;
}

/** A notice to pay is over once they paid the rent that was open then, also when more rent is open by now. */
export const isSettled = (
  { kind, givenOn }: Pick<Notice, 'kind' | 'givenOn'>,
  unpaidSince: string | null,
): boolean => kind === 'pay_or_vacate' && (unpaidSince === null || unpaidSince > givenOn);

/** Property Code 24.005(a), unless the lease says something else. */
export const FEWEST_NOTICE_DAYS = 3;

type Given = Pick<Notice, 'leaveBy' | 'givenOn' | 'how'>;

/** The day after their time is over. */
export const canFileFrom = ({ leaveBy, givenOn }: Given): string =>
  daysAfter(leaveBy ?? lastDayOfNotice(givenOn, FEWEST_NOTICE_DAYS), 1);

/** What a judge may ask about, as far as ypuf can tell. */
export function noticeProblems({ leaveBy, givenOn, how }: Given): string[] {
  const threeDays = lastDayOfNotice(givenOn, FEWEST_NOTICE_DAYS);
  return [
    ...(leaveBy !== null && leaveBy < threeDays
      ? [
          t`It gives them until ${longDate(leaveBy)}, and 3 days after they got it is ${longDate(threeDays)}. Give them a new one, unless your lease says fewer days.`,
        ]
      : []),
    ...(how === 'email'
      ? [t`Email only counts when they agreed to that in writing. Have that paper with you.`]
      : []),
    ...(how === 'other'
      ? [t`The law names four ways. Any other one only counts when you can show that they really got it.`]
      : []),
  ];
}
