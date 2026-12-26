import { longDate } from '../dates.ts';
import { wholeAmount } from '../format.ts';
import { t } from '../translate.ts';
import { askAddress, askLandlord, isNone, landlordLine, landlordOf } from './common.ts';
import { type Answers, type Block, orBlank, type PaperForm, texasLaw } from './paper.ts';

export const FAIR_HOUSING =
  'Race, color, religion, sex, disability, having children, and where someone comes from play no part in it. That’s the law, and the same rules go for everyone who applies.';

/** The words that Property Code 92.3515(c) gives. They have to stand out. */
export const ACKNOWLEDGMENT =
  'Signing this acknowledgment indicates that you have had the opportunity to review the landlord’s tenant selection criteria. The tenant selection criteria may include factors such as criminal history, credit history, current income, and rental history. If you do not meet the selection criteria, or if you provide inaccurate or incomplete information, your application may be rejected and your application fee will not be refunded.';

export const okayWords = (landlord: string): string =>
  `What I wrote here is true and complete. ${landlord} may check it. For that, my landlords and employers may answer questions about me, and a screening company may give a report on my credit, my rental history, and any criminal record. This is only for deciding on this application. It isn’t a lease, and nobody has promised me the home yet.`;

const money = (amount: string | undefined) => (amount?.trim() ? wholeAmount(amount) : '');
const day = (date: string | undefined) => (date ? longDate(date) : '');

/** Room for this many earlier homes. */
const HOMES = ['Where you live now', 'Where you lived before that'];

const homeRows = (): [string, string][] => [
  ['Address', ''],
  ['From when to when', ''],
  ['Rent a month', ''],
  ['Landlord, and their phone or email', ''],
  ['Why you’re leaving, or left', ''],
];

export const APPLICATION: PaperForm = {
  title: t`Rental application`,
  about: t`How you choose, on the first page, and then what you ask everyone`,
  when: 'before',
  questions: (facts) => [
    askLandlord(facts),
    askAddress(facts),
    { id: 'rent', label: t`Rent a month`, type: 'amount', usual: facts.lease?.rent ?? '' },
    { id: 'deposit', label: t`Deposit`, type: 'amount', usual: facts.lease?.deposit ?? '' },
    { id: 'readyOn', label: t`Ready to move in on`, type: 'date', usual: '' },
    {
      id: 'fee',
      isForAll: true,
      label: t`Application fee`,
      hint: t`What checking someone costs you. 0 for none.`,
      type: 'amount',
      usual: '',
    },
    {
      id: 'returnTo',
      isForAll: true,
      label: t`Where they send it`,
      type: 'text',
      usual: facts.landlordEmail,
    },
    {
      id: 'income',
      isForAll: true,
      label: t`Income you ask for`,
      hint: t`These four are only a start. Change them to what you really go by.`,
      type: 'long',
      usual: 'Income before taxes of at least 3 times the rent, for everyone applying together.',
    },
    {
      id: 'rentalHistory',
      isForAll: true,
      label: t`Rental history you ask for`,
      type: 'long',
      usual: 'No eviction and no unpaid rent owed to an earlier landlord in the last 5 years.',
    },
    {
      id: 'credit',
      isForAll: true,
      label: t`Credit you ask for`,
      type: 'long',
      usual: 'No unpaid debt to a landlord or a utility. A low score alone isn’t a no.',
    },
    {
      id: 'criminal',
      isForAll: true,
      label: t`How you look at criminal history`,
      hint: t`Never count an arrest without a conviction.`,
      type: 'long',
      usual:
        'Convictions are looked at one by one: what it was, how long ago, and what has happened since. An arrest without a conviction doesn’t count.',
    },
  ],
  tips: [
    {
      text: t`Give the first page to everyone along with the application, and keep the one they signed. Without it, you owe the fee back to anyone you turn down.`,
      ...texasLaw('92.3515'),
    },
    {
      text: t`Answer within 7 days. After that the law takes it as a no, and a deposit goes back.`,
      ...texasLaw('92.352'),
    },
    {
      text: t`It doesn’t ask for a Social Security number or a date of birth, so that you never have to guard them. For a credit check, use a screening service where they type it in themselves.`,
    },
    {
      text: t`If a report is why you say no, federal law wants you to tell them which company it came from.`,
      cite: '15 USC 1681m',
      url: 'https://www.law.cornell.edu/uscode/text/15/1681m',
    },
  ],
  write(answers) {
    return {
      title: 'How I choose who rents this home',
      blocks: [
        {
          kind: 'facts',
          rows: [
            ['The home', answers.address ?? ''],
            ['Landlord', landlordLine(answers)],
          ],
        },
        { kind: 'text', text: `I look at these things for everyone who applies. ${FAIR_HOUSING}` },
        ...criteria(answers),
        {
          kind: 'legal',
          text: ACKNOWLEDGMENT,
        },
        { kind: 'signatures', people: [{ name: '', role: 'Applicant' }] },
        { kind: 'page', title: 'Rental application' },
        {
          kind: 'text',
          text: 'Each adult who wants to live there fills in one of these. Please leave out your Social Security number.',
        },
        {
          kind: 'facts',
          rows: [
            ['The home', answers.address ?? ''],
            ['Rent a month', money(answers.rent)],
            ['Deposit', money(answers.deposit)],
            ['Ready to move in on', day(answers.readyOn)],
            ['Application fee', isNone(answers.fee) ? 'None' : money(answers.fee)],
            ['Send it to', answers.returnTo ?? ''],
          ],
        },
        { kind: 'heading', text: 'You' },
        {
          kind: 'facts',
          rows: [
            ['Full name', ''],
            ['Phone', ''],
            ['Email', ''],
            ['When you’d like to move in', ''],
            ['Someone to call in an emergency, and their phone', ''],
          ],
        },
        { kind: 'heading', text: 'Everyone else who would live there' },
        {
          kind: 'table',
          head: ['Name', '18 or older?'],
          rows: Array.from({ length: 3 }, () => ['', '']),
        },
        ...HOMES.flatMap((title) => [
          { kind: 'heading' as const, text: title },
          { kind: 'facts' as const, rows: homeRows() },
        ]),
        { kind: 'heading', text: 'Work and income' },
        {
          kind: 'facts',
          rows: [
            ['Where you work, and since when', ''],
            ['Someone there who can confirm it, and their phone', ''],
            ['Income a month, before taxes', ''],
            ['Other income you want counted', ''],
          ],
        },
        { kind: 'heading', text: 'Pets' },
        {
          kind: 'text',
          text: 'What kind, what breed, and how big. An animal that helps with a disability isn’t a pet, so you don’t have to list it here.',
        },
        { kind: 'room', lines: 2 },
        { kind: 'heading', text: 'Anything I should know' },
        {
          kind: 'text',
          text: 'If something in your rental, credit, or criminal history could come up, you can explain it here.',
        },
        { kind: 'room', lines: 3 },
        { kind: 'heading', text: 'Your okay' },
        {
          kind: 'text',
          text: okayWords(landlordOf(answers)),
        },
        { kind: 'signatures', people: [{ name: '', role: 'Applicant' }] },
      ],
    };
  },
};

export const criteria = ({ income, rentalHistory, credit, criminal }: Answers): Block[] => [
  {
    kind: 'list',
    items: [
      `Income. ${orBlank(income)}`,
      `Rental history. ${orBlank(rentalHistory)}`,
      `Credit. ${orBlank(credit)}`,
      `Criminal history. ${orBlank(criminal)}`,
      'Your answers. They have to be true and complete.',
    ],
  },
  {
    kind: 'text',
    text: 'I can say no because of any one of these. If something looks bad on paper and there’s more to it, tell me in the application.',
  },
];

const ASKED = [
  'Moved in on',
  'Moved out on',
  'Rent a month',
  'How often was the rent late?',
  'Is any rent or other money still owed? How much?',
  'Did you send any notices about broken lease rules? What for?',
  'Was there damage beyond normal wear and tear?',
  'Did they give the notice that the lease asked for?',
  'Did the deposit go back? If not all of it, why?',
  'Would you rent to them again?',
];

export const RENTAL_HISTORY: PaperForm = {
  title: t`Rental history check`,
  about: t`Ten questions for an earlier landlord, with the applicant’s okay`,
  when: 'before',
  questions: (facts) => [
    { id: 'to', label: t`Earlier landlord`, type: 'text', usual: '' },
    { id: 'applicant', label: t`Applicant`, type: 'text', usual: '' },
    { id: 'rented', label: t`Address they rented there`, type: 'text', usual: '' },
    askLandlord(facts),
    {
      id: 'replyTo',
      isForAll: true,
      label: t`Where the answer goes`,
      type: 'text',
      usual: facts.landlordEmail,
    },
    { id: 'by', label: t`By when`, type: 'date', usual: '' },
  ],
  tips: [
    {
      text: t`Ask about everyone who applies, and ask the same questions. Don’t ask about children, health, religion, or where someone comes from.`,
      cite: '42 USC 3604',
      url: 'https://www.law.cornell.edu/uscode/text/42/3604',
    },
    {
      text: t`Look up who owns the place before you believe a landlord you only know from the application. The county’s website says so.`,
    },
  ],
  write(answers) {
    const { to, applicant, rented, replyTo, by } = answers;
    return {
      title: 'Rental history check',
      blocks: [
        {
          kind: 'facts',
          rows: [
            ['To', to ?? ''],
            ['About', applicant ?? ''],
            ['Rented from you', rented ?? ''],
          ],
        },
        {
          kind: 'text',
          text: `${orBlank(applicant)} has applied to rent a home from me and gave your name as an earlier landlord. Could you answer these questions${by ? ` by ${longDate(by)}` : ''}? Please send them to ${orBlank(replyTo)}. Thank you.`,
        },
        { kind: 'text', text: landlordOf(answers) },
        { kind: 'facts', rows: ASKED.map((question) => [question, '']) },
        {
          kind: 'facts',
          rows: [
            ['Answered by', ''],
            ['Phone or email', ''],
            ['Date', ''],
          ],
        },
        { kind: 'heading', text: 'The applicant’s okay' },
        {
          kind: 'text',
          text: `I’m okay with my earlier landlord answering these questions for ${landlordOf(answers)}, who uses the answers only to decide on my application.`,
        },
        { kind: 'signatures', people: [{ name: applicant?.trim() ?? '', role: 'Applicant' }] },
      ],
    };
  },
};
