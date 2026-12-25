import { longDate } from '../dates.ts';
import { wholeAmount } from '../format.ts';
import { toCents } from '../money.ts';
import { t } from '../translate.ts';
import { askWhoAndWhere, tenantsOf } from './common.ts';
import {
  type Answers,
  BLANK,
  type Block,
  type PaperFacts,
  type PaperForm,
  type Question,
  type Tip,
  texasLaw,
} from './paper.ts';
import { lastDayOfNotice } from './texas-days.ts';

const FEWEST_DAYS = 3;
const MOST_DAYS = 90;

const askWhen = ({ today }: PaperFacts): Question[] => [
  {
    id: 'receivedOn',
    label: t`The day they get it`,
    hint: t`The days count from the day after. Mail takes longer than handing it over.`,
    type: 'date',
    usual: today,
  },
  {
    id: 'days',
    label: t`Days they have`,
    hint: t`At least 3, or what your lease says`,
    type: 'number',
    usual: String(FEWEST_DAYS),
  },
  { id: 'contact', label: t`Your phone or email`, type: 'text', usual: '' },
];

const TIPS: Tip[] = [
  {
    text: t`Hand it to a tenant who is 16 or older, leave it in plain sight inside the home, or mail it. Email only counts if they agreed to that in writing.`,
    ...texasLaw('24.005'),
  },
  {
    text: t`Weekends and holidays count, but the last day can’t be one. ypuf moves it to the next working day.`,
    ...texasLaw('24.0042'),
  },
  {
    text: t`Never change the locks or cut off the utilities to get someone out. Only a court can do that.`,
    ...texasLaw('92.0081'),
  },
  {
    text: t`Not within 6 months after they asked for a repair or used another right, unless they really broke the lease.`,
    ...texasLaw('92.331'),
  },
  {
    text: t`If your mortgage is backed by the government, or the rent is, a federal rule may give them 30 days. Ask a lawyer.`,
  },
];

const daysIn = ({ days }: Answers): number =>
  Math.min(MOST_DAYS, Math.max(1, Math.floor(Number(days)) || FEWEST_DAYS));

const deadlineOf = (answers: Answers): string =>
  answers.receivedOn ? longDate(lastDayOfNotice(answers.receivedOn, daysIn(answers))) : BLANK;

function problems(answers: Answers): string[] {
  return daysIn(answers) < FEWEST_DAYS ? [t`Fewer than 3 days only counts when your lease says so.`] : [];
}

const text = (words: string): Block => ({ kind: 'text', text: words });

const start = ({ landlord, address, contact, ...answers }: Answers): Block => ({
  kind: 'facts',
  rows: [
    ['To', answers.tenants?.trim() ? `${tenantsOf(answers)}, and everyone else who lives there` : ''],
    ['The home', address ?? ''],
    ['From', landlord ?? ''],
    ['Phone or email', contact ?? ''],
    ['Date', ''],
  ],
});

const end = ({ landlord }: Answers): Block[] => [
  text(
    'This notice is given under Section 24.005 of the Texas Property Code. I keep every other right I have under the lease and the law.',
  ),
  { kind: 'signatures', people: [{ name: landlord?.trim() ?? '', role: 'Landlord' }] },
  { kind: 'heading', text: 'How it was delivered' },
  {
    kind: 'boxes',
    items: [
      'Handed to a tenant who is 16 or older: ______________________________',
      'Left inside the home, in plain sight, at: ______________________________',
      'Mailed or sent with a delivery service. Tracking number: ______________________________',
      'Emailed, because the lease or another signed paper says that email counts: ______________________________',
    ].map((words) => ({ text: words, isTicked: false })),
  },
  {
    kind: 'facts',
    rows: [
      ['Date and time', ''],
      ['By whom', ''],
    ],
  },
];

export const PAY_OR_VACATE: PaperForm = {
  title: t`Notice to pay rent or vacate`,
  about: t`For late rent. They can pay and stay, or move out`,
  when: 'trouble',
  questions: (facts) => [
    ...askWhoAndWhere(facts),
    {
      id: 'owed',
      label: t`Unpaid rent`,
      hint: t`Only rent, without fees`,
      type: 'amount',
      usual: facts.lease && toCents(facts.lease.unpaidRent) > 0 ? facts.lease.unpaidRent : '',
    },
    {
      id: 'since',
      label: t`Due since`,
      type: 'date',
      usual: facts.lease?.unpaidSince ?? '',
    },
    { id: 'payHow', label: t`How they can pay it`, type: 'text', usual: '' },
    ...askWhen(facts),
  ],
  tips: [
    {
      text: t`Since January 1, 2026, a tenant who was never late before has to get this notice, with the chance to pay. It’s also fine for someone who was.`,
      ...texasLaw('24.005'),
    },
    {
      text: t`Taking part of the rent after this can undo the notice. Ask a lawyer first.`,
    },
    ...TIPS,
  ],
  problems,
  write(answers) {
    const { owed, since, payHow } = answers;
    const amount = owed?.trim() ? wholeAmount(owed) : `$${BLANK}`;
    return {
      title: 'Notice to pay rent or vacate',
      blocks: [
        start(answers),
        text(`You owe ${amount} in rent.${since ? ` It has been due since ${longDate(since)}.` : ''}`),
        text(`Please do one of these two things by the end of ${deadlineOf(answers)}:`),
        {
          kind: 'list',
          items: [
            `Pay the ${amount}. Then you can stay.${payHow?.trim() ? ` You can pay by ${payHow.trim()}.` : ''}`,
            'Or move out with everything you own, and give back the keys.',
          ],
        },
        text('If neither has happened by then, I may file an eviction case with the justice court.'),
        ...end(answers),
      ],
    };
  },
};

export const VACATE: PaperForm = {
  title: t`Notice to vacate`,
  about: t`For a broken lease, or one that has ended. For late rent, use the other one`,
  when: 'trouble',
  questions: (facts) => [
    ...askWhoAndWhere(facts),
    {
      id: 'why',
      label: t`Why`,
      type: 'choice',
      options: [
        { id: 'broken', label: t`They broke the lease` },
        { id: 'ended', label: t`The lease has ended, and they’re still there` },
      ],
      usual: 'broken',
    },
    {
      id: 'what',
      label: t`What happened, and when`,
      hint: t`Name the part of the lease. Only what you can show.`,
      type: 'long',
      usual: '',
    },
    ...askWhen(facts),
  ],
  tips: [
    {
      text: t`A lease from month to month doesn’t end with this. It takes a month’s notice first.`,
      ...texasLaw('91.001'),
    },
    ...TIPS,
  ],
  problems,
  write(answers) {
    const { why, what } = answers;
    return {
      title: 'Notice to vacate',
      blocks: [
        start(answers),
        text(
          why === 'ended'
            ? 'Your lease has ended, and you still live in the home.'
            : 'You have broken the lease, and I end your right to live in the home because of it.',
        ),
        what?.trim()
          ? text(`This is what happened: ${what.trim()}`)
          : { kind: 'room', lines: why === 'ended' ? 1 : 4 },
        text(
          `Please move out with everything you own, and give back the keys, by the end of ${deadlineOf(answers)}.`,
        ),
        text('If you’re still there after that, I may file an eviction case with the justice court.'),
        ...end(answers),
      ],
    };
  },
};
