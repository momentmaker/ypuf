import { daysAfter } from './dates.ts';
import { dayOf, listOf } from './format.ts';
import { firstNamesOf, type Letter } from './letters.ts';
import { toCents } from './money.ts';
import type { Paper } from './papers/paper.ts';
import { lastDayOfNotice } from './papers/texas-days.ts';
import type { Listing, Property } from './records.ts';
import { HOME_TIME_ZONE } from './report.ts';
import { t, writeIn } from './translate.ts';

/** How the owner chooses. The same for everyone who applies with one ad, and the application says so. */
export interface HomeRules {
  /** Who rents it out. */
  landlord: string;
  /** Dollars as text. "0" when it costs nothing. */
  fee: string;
  income: string;
  rentalHistory: string;
  credit: string;
  criminal: string;
}

/** What somebody applied for, the way it was on that day. */
export interface AdTerms extends HomeRules {
  address: string;
  rent: string;
  deposit: string | null;
}

/** What an ad shows to a stranger who scans the sign. */
export type PublicAd = Pick<
  Listing,
  | 'id'
  | 'unit'
  | 'headline'
  | 'description'
  | 'rent'
  | 'deposit'
  | 'availableOn'
  | 'isGuess'
  | 'leaseMonths'
  | 'pets'
  | 'parking'
  | 'laundry'
  | 'utilitiesIncluded'
  | 'otherFacts'
  | 'contact'
  | 'place'
> & { photos: { id: string }[]; rules: HomeRules };

/** Everything that is for rent where the sign stands. */
export interface ScannedSign {
  state: string;
  zip: string;
  /** How to draw it. */
  home: Pick<Property, 'id' | 'kind' | 'building' | 'house'>;
  ads: PublicAd[];
}

export const HOW_LONG = ['under_1', 'under_2', 'over_2'] as const;
export type HowLong = (typeof HOW_LONG)[number];

/** In English, because it goes on the application. */
export const HOW_LONG_WORDS: Record<HowLong, string> = {
  under_1: 'Less than a year',
  under_2: '1 to 2 years',
  over_2: 'More than 2 years',
};

/** What each adult writes about themselves. */
export interface AboutApplicant {
  address: string;
  livedThere: HowLong;
  /** Dollars a month, as text. Null when they pay nobody. */
  rentNow: string | null;
  /** And how to reach them. */
  landlord: string | null;
  leaving: string | null;
  /** Only when they haven't been at the address for 2 years. */
  before: { address: string; landlord: string | null } | null;
  /** Dollars a month before taxes, as text. */
  income: string;
  incomeFrom: string;
  /** Anything the owner should know. */
  more: string | null;
}

/** What only the first of them says, for all. */
export interface AboutGroup {
  moveInOn: string | null;
  /** With children. */
  people: number;
  pets: string | null;
}

export const MOST_ADULTS = 8;
export const MOST_PEOPLE = 20;

export type ApplicationStatus = 'waiting' | 'yes' | 'no' | 'taken_back';

/** What somebody with a link to their application gets to see. */
export interface MyApplication {
  terms: AdTerms;
  state: string;
  zip: string;
  /** How to reach the owner, from the ad. */
  contact: string | null;
  status: ApplicationStatus;
  /** Whether the ad still takes applications, so that the others can still do their part. */
  isOpen: boolean;
  me: { name: string; signedAt: string | null; typedName: string | null; paper: Paper | null };
  /** The other adults. Only the first of them gets the links to pass on. */
  others: { name: string; isDone: boolean; link: string | null }[];
  group: AboutGroup;
  /** Null until all of them are done. */
  answerBy: string | null;
}

/** The same steps for everyone who applies. */
export const APPLICANT_CHECKS = ['id', 'income', 'landlord', 'report'] as const;
export type ApplicantCheck = (typeof APPLICANT_CHECKS)[number];
/** The day the owner did each. */
export type ApplicantChecks = Partial<Record<ApplicantCheck, string>>;

export interface Applicant {
  id: string;
  name: string;
  email: string | null;
  phone: string | null;
  signedAt: string | null;
  checks: ApplicantChecks;
}

export const REASONS = [
  'income',
  'rental_history',
  'credit',
  'criminal',
  'answers',
  'taken',
  'other',
] as const;
export type Reason = (typeof REASONS)[number];

/** A report that played a part in a no. Federal law wants the applicant to know which company wrote it. */
export interface ReportUsed {
  applicantId: string;
  /** Its name, address, and phone number. */
  company: string;
  /** The score and what goes with it, when a score played a part. */
  score?: string | undefined;
}

export type ApplicationAnswer =
  | { answer: 'yes'; words?: string | undefined }
  | { answer: 'no'; because: Reason; words?: string | undefined; reports?: ReportUsed[] | undefined };

export interface Application {
  id: string;
  clusterId: string;
  propertyId: string;
  listingId: string;
  unitId: string | null;
  /** Such as "Oakline house, Unit C". */
  place: string;
  status: ApplicationStatus;
  terms: AdTerms;
  group: AboutGroup;
  applicants: Applicant[];
  /** What all of them make a month, as text. Null until all of them are done. */
  income: string | null;
  createdAt: string;
  /** When the last of them was done. */
  finishedAt: string | null;
  /** Their place in line, from 1, among those who still wait for an answer. */
  turn: number | null;
  /** From before the ad was used again for somebody new. */
  isPast: boolean;
  /** Somebody who finished before them has a yes. */
  isTaken: boolean;
  /** The last day to answer. */
  answerBy: string | null;
  answeredAt: string | null;
}

export interface ApplicationDetail extends Application {
  applicants: (Applicant & {
    about: AboutApplicant | null;
    typedName: string | null;
    paper: Paper | null;
  })[];
  answer: ApplicationAnswer | null;
}

/** Change it with the words below. It says which ones somebody agreed to. */
export const APPLICANT_CONSENT_VERSION = 'application 2026-12-25';

/** How long the link in their email shows it. */
export const APPLICATION_LINK_DAYS = 90;

/** What someone agrees to before they sign it on a screen. The federal law on electronic signatures wants these points. */
export const applicantPoints = (landlord: string, contact: string | null): string[] => [
  t`You sign on this screen instead of on paper, and it counts the same.`,
  t`You don’t have to. To apply on paper, or to get a paper copy later for free, ask ${contact === null ? landlord : `${landlord} (${contact})`}.`,
  t`You can change your mind until you send it, and take it back after that.`,
  t`You need something that opens websites and PDFs, and your email address. A link to your application comes there and works for ${APPLICATION_LINK_DAYS} days. Save the PDF from it, so you have a copy for good.`,
  t`This is only for this one application.`,
];

/** Twice what the law gives the owner to answer. Somebody who waited longer than that has moved on. */
export const DAYS_IN_LINE = 14;

/** Texas Property Code 92.352: after 7 days without an answer, it counts as a no. */
const DAYS_TO_ANSWER = 7;

export const answerBy = (finishedAt: string): string =>
  daysAfter(dayOf(finishedAt, HOME_TIME_ZONE), DAYS_TO_ANSWER);

/** The law gives until the next working day when the last one is on a weekend or a holiday. */
export const isTooLate = (finishedAt: string, today: string): boolean =>
  today > lastDayOfNotice(dayOf(finishedAt, HOME_TIME_ZONE), DAYS_TO_ANSWER);

/** Such as 3.4. Rounded down, so that it never looks like enough when it isn't. */
export function timesTheRent(income: string, rent: string): number | null {
  const cents = toCents(rent);
  return cents === 0 ? null : Math.floor((toCents(income) * 10) / cents) / 10;
}

/** How a stranger's application is shown wherever there's one line for it. */
export const applicantNames = (applicants: readonly { name: string }[]): string =>
  listOf(applicants.map(({ name }) => name));

/** Reads as one of the points in "How I choose who rents this home". */
const POINTS: Partial<Record<Reason, string>> = {
  income: 'income',
  rental_history: 'rental history',
  credit: 'credit history',
  criminal: 'criminal history',
  answers: 'answers that are true and complete',
};

/** Checked on 2026-12-25 on SmartMove's own form for this letter and with the CFPB. */
export const SMARTMOVE = {
  url: 'https://www.mysmartmove.com',
  company:
    'TransUnion Rental Screening Solutions, Inc., P.O. Box 800, Woodlyn, PA 19094, phone (800) 230-9376',
};

const body = (names: string, sender: string, paragraphs: (string | undefined | false)[]): string =>
  [`Hi ${names},`, ...paragraphs.filter(Boolean), `Thank you,\n${sender}`].join('\n\n');

const called = (applicants: readonly { name: string }[]): string =>
  firstNamesOf(applicants.map(({ name }) => ({ name, email: null, phone: null })));

interface Answered {
  terms: AdTerms;
  sender: string;
}

/** In English, like every letter to a tenant. */
export const yesLetter = (
  { terms, sender }: Answered,
  applicants: readonly { name: string }[],
  words?: string,
): Letter =>
  writeIn(null, () => ({
    subject: `Yes to your application for ${terms.address}`,
    body: body(called(applicants), sender, [
      `Good news: I’d like to rent you ${terms.address}.`,
      words,
      'Next, I’ll send you the lease to read and sign. The home is yours once all of us have signed it. If you have a question, or if you changed your mind, just write back.',
    ]),
  }));

/** What the Fair Credit Reporting Act wants in it, 15 USC 1681m(a). */
const reportWords = ({ company, score }: ReportUsed): (string | undefined | false)[] => [
  `Something in a report about you played a part. It came from ${company}. They didn’t make this decision, and they can’t tell you the reasons for it.`,
  score && `A credit score played a part, too. ${score}`,
  'You can get a free copy of the report from them if you ask within 60 days. You can also dispute with them anything in it that’s wrong or incomplete.',
];

/** One for each of them, because what's in a report is nobody else's business. */
export const noLetter = (
  { terms, sender }: Answered,
  applicant: { id: string; name: string },
  { because, words, reports = [] }: Omit<Extract<ApplicationAnswer, { answer: 'no' }>, 'answer'>,
): Letter =>
  writeIn(null, () => {
    const report = reports.find(({ applicantId }) => applicantId === applicant.id);
    const point = POINTS[because];
    return {
      subject: `Your application for ${terms.address}`,
      body: body(called([applicant]), sender, [
        `Thank you for applying for ${terms.address}. I can’t offer it to you.`,
        because === 'taken' &&
          'Somebody who applied before you meets everything I look for, so the home is taken.',
        point && `It came down to one of the points in “How I choose who rents this home”: ${point}.`,
        words,
        ...(report ? reportWords(report) : []),
      ]),
    };
  });

/** What the checkbox at the end stands for. The application has the same words. */
export const REASON_LABELS: Record<Reason, string> = {
  income: t`Income`,
  rental_history: t`Rental history`,
  credit: t`Credit history`,
  criminal: t`Criminal history`,
  answers: t`Their answers weren’t true or complete`,
  taken: t`Somebody who applied before them gets it`,
  other: t`Something else`,
};
