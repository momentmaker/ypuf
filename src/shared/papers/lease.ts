import { longDate, ordinal } from '../dates.ts';
import { wholeAmount } from '../format.ts';
import { fromCents, toCents } from '../money.ts';
import { STATE_RULES } from '../state-rules.ts';
import { t } from '../translate.ts';
import {
  askSpecial,
  askWhoAndWhere,
  FLOOD_QUESTIONS,
  FLOOD_TIP,
  floodNotice,
  signedByBoth,
  special,
  tenantsOf,
} from './common.ts';
import {
  type Answers,
  BLANK,
  type Block,
  orBlank,
  type PaperFacts,
  type PaperForm,
  type Question,
  texasLaw,
} from './paper.ts';

const FEWEST_GRACE_DAYS = 2;
const USUAL_FEE_PERCENT = 5;
const LEAD_YEAR = 1978;
const EPA_BOOKLET = 'https://www.epa.gov/lead/protect-your-family-lead-your-home-english';

const mayHaveLead = ({ yearBuilt }: PaperFacts): boolean => yearBuilt === null || yearBuilt < LEAD_YEAR;

const amountOr = (amount: string | undefined): string => (amount?.trim() ? wholeAmount(amount) : `$${BLANK}`);

const isMoney = (amount: string | undefined): amount is string =>
  Boolean(amount?.trim()) && toCents(amount ?? '0') > 0;

/** The share of the rent that Texas counts as a reasonable late fee without any proof. */
const mostPercent = ({ unitCount }: PaperFacts): number => {
  const { smallPercent, bigPercent } = STATE_RULES.TX?.lateFee ?? { smallPercent: 0, bigPercent: 0 };
  return unitCount > 4 ? bigPercent : smallPercent;
};

const usualFee = (rent: string): string =>
  fromCents(Math.round((toCents(rent) * USUAL_FEE_PERCENT) / 100 / 500) * 500);

function questions(facts: PaperFacts): Question[] {
  const { lease, landlordEmail, unitCount } = facts;
  return [
    ...askWhoAndWhere(facts),
    { id: 'startsOn', label: t`First day`, type: 'date', usual: lease?.startsOn ?? '' },
    {
      id: 'endsOn',
      label: t`Last day`,
      hint: t`Leave it empty for month to month.`,
      type: 'date',
      usual: lease?.endsOn ?? '',
    },
    {
      id: 'after',
      label: t`After the last day`,
      type: 'choice',
      options: [
        { id: 'monthly', label: t`It goes on from month to month` },
        { id: 'over', label: t`It’s over, unless you both sign again` },
      ],
      usual: 'monthly',
    },
    { id: 'rent', label: t`Rent a month`, type: 'amount', usual: lease?.rent ?? '' },
    {
      id: 'dueDay',
      label: t`Day of the month it’s due`,
      type: 'number',
      usual: lease ? String(lease.dueDay) : '1',
    },
    {
      id: 'payHow',
      label: t`How they pay`,
      hint: t`Something that leaves a record. Without this line, you’d have to take cash.`,
      type: 'text',
      usual: 'check, money order, or bank transfer',
    },
    { id: 'payTo', label: t`Where they pay`, type: 'text', usual: '' },
    {
      id: 'graceDays',
      label: t`Full days late before a fee`,
      hint: t`At least 2 in Texas`,
      type: 'number',
      usual: String(Math.max(FEWEST_GRACE_DAYS, lease?.graceDays ?? FEWEST_GRACE_DAYS)),
    },
    {
      id: 'lateFee',
      label: t`Late fee`,
      hint: t`Texas counts up to ${mostPercent(facts)}% of the rent as fair, with the daily fees in it.`,
      type: 'amount',
      usual: lease ? usualFee(lease.rent) : '',
    },
    {
      id: 'dailyFee',
      label: t`And for each day after that`,
      hint: t`Leave it empty for none.`,
      type: 'amount',
      usual: '',
    },
    { id: 'deposit', label: t`Deposit`, type: 'amount', usual: lease?.deposit ?? '' },
    {
      id: 'others',
      label: t`Who else lives there`,
      hint: t`People who don’t sign, such as children. Write “nobody” if that’s so.`,
      type: 'text',
      usual: '',
    },
    {
      id: 'comesWith',
      label: t`What comes with it`,
      type: 'text',
      usual: 'refrigerator, stove, and dishwasher',
    },
    {
      id: 'tenantPays',
      label: t`Tenants pay for`,
      type: 'text',
      usual: 'electricity, gas, water, trash, and internet',
    },
    { id: 'landlordPays', label: t`You pay for`, type: 'text', usual: '' },
    {
      id: 'yard',
      label: t`Who mows the yard`,
      type: 'choice',
      options: [
        { id: 'tenant', label: t`Tenants` },
        { id: 'landlord', label: t`You` },
        { id: 'none', label: t`There’s no yard` },
      ],
      usual: unitCount > 1 ? 'landlord' : 'tenant',
    },
    {
      id: 'smoking',
      label: t`Smoking`,
      type: 'choice',
      options: [
        { id: 'never', label: t`Not anywhere` },
        { id: 'outside', label: t`Outside only` },
      ],
      usual: 'never',
    },
    {
      id: 'pets',
      label: t`Pets`,
      type: 'choice',
      options: [
        { id: 'none', label: t`None` },
        { id: 'agreement', label: t`Yes, with a pet agreement` },
      ],
      usual: 'none',
    },
    {
      id: 'parking',
      label: t`Parking rules`,
      type: 'text',
      usual:
        unitCount > 1 ? 'Park only in the spaces that come with the home, and don’t block anyone else.' : '',
    },
    {
      id: 'insurance',
      label: t`Renters insurance`,
      type: 'choice',
      options: [
        { id: 'required', label: t`They have to have it` },
        { id: 'suggested', label: t`You suggest it` },
      ],
      usual: 'suggested',
    },
    {
      id: 'landlordAddress',
      label: t`Your address for mail`,
      hint: t`Texas tenants have a right to it.`,
      type: 'text',
      usual: '',
    },
    { id: 'landlordEmail', label: t`Your email`, type: 'text', usual: landlordEmail },
    {
      id: 'emergencyPhone',
      label: t`Phone number for emergencies`,
      hint: t`Texas wants tenants to have one.`,
      type: 'text',
      usual: '',
    },
    {
      id: 'emailCounts',
      label: t`Notices by email`,
      hint: t`Only a yes in writing makes an emailed notice to vacate count.`,
      type: 'choice',
      options: [
        { id: 'yes', label: t`They count` },
        { id: 'no', label: t`Paper only` },
      ],
      usual: 'yes',
    },
    ...FLOOD_QUESTIONS.map((ask) => ask(facts)),
    ...(mayHaveLead(facts) ? LEAD_QUESTIONS() : []),
    askSpecial(facts),
  ];
}

/** Nothing is ticked for them, because each answer is a statement that they sign. */
const LEAD_QUESTIONS = (): Question[] => [
  {
    id: 'leadKnown',
    label: t`Do you know of lead paint there?`,
    hint: t`For homes built before 1978, or when nobody knows`,
    type: 'choice',
    options: [
      { id: '', label: t`I haven’t looked yet` },
      { id: 'no', label: t`Not that I know of` },
      { id: 'yes', label: t`Yes` },
    ],
    usual: '',
  },
  {
    id: 'leadReports',
    label: t`Do you have any reports about lead?`,
    hint: t`The tenants get a copy of each one.`,
    type: 'choice',
    options: [
      { id: '', label: t`I haven’t looked yet` },
      { id: 'no', label: t`No` },
      { id: 'yes', label: t`Yes` },
    ],
    usual: '',
  },
];

function problems(answers: Answers, facts: PaperFacts): string[] {
  const found: string[] = [];
  const percent = mostPercent(facts);
  if (isMoney(answers.lateFee) && isMoney(answers.rent)) {
    const most = Math.floor((toCents(answers.rent) * percent) / 100);
    if (toCents(answers.lateFee) > most) {
      found.push(
        t`That late fee is more than ${percent}% of the rent, which is ${wholeAmount(fromCents(most))}. If a court finds it unfair, you’d owe them $100, three times the fee, and their lawyer.`,
      );
    }
  }
  if (Number(answers.graceDays) < FEWEST_GRACE_DAYS) {
    found.push(t`In Texas, a late fee has to wait until the rent is 2 full days late.`);
  }
  return found;
}

/** Numbers the parts by itself, so that one can be left out. */
function numbered(parts: { title: string; blocks: Block[] }[]): Block[] {
  return parts.flatMap(({ title, blocks }, i) => [
    { kind: 'heading' as const, text: `${i + 1}. ${title}` },
    ...blocks,
  ]);
}

const text = (words: string): Block => ({ kind: 'text', text: words });
const legal = (words: string): Block => ({ kind: 'legal', text: words });
const list = (...items: (string | false)[]): Block => ({
  kind: 'list',
  items: items.filter((item) => item !== false),
});

function term({ startsOn, endsOn, after }: Answers): Block[] {
  const start = startsOn ? longDate(startsOn) : BLANK;
  const monthly =
    'Either side can end it with at least one month’s notice in writing. Rent is then due up to the day it ends.';
  return [
    text(
      endsOn
        ? `The lease starts on ${start} and ends on ${longDate(endsOn)}.`
        : `The lease starts on ${start} and goes on from month to month. ${monthly}`,
    ),
    ...(endsOn
      ? [
          text(
            after === 'over'
              ? 'It ends that day without a notice from anyone. If Tenant wants to stay longer, both sides sign a new term first.'
              : `After that day it goes on from month to month, and everything else in it stays the same. ${monthly} If either side wants it to end on the last day itself, they say so in writing at least one month ahead.`,
          ),
        ]
      : []),
    text(
      'If Tenant can’t move in on the first day because the home isn’t ready, no rent is due for the days before it is. If that takes more than 7 days, Tenant may cancel this lease and get back everything paid.',
    ),
  ];
}

function rentParts(answers: Answers, facts: PaperFacts): { title: string; blocks: Block[] }[] {
  const { rent, dueDay, payHow, payTo, graceDays, lateFee, dailyFee, deposit } = answers;
  const day = Number(dueDay) >= 1 ? ordinal(Number(dueDay)) : BLANK;
  const grace = Math.max(FEWEST_GRACE_DAYS, Number(graceDays) || FEWEST_GRACE_DAYS);
  const fees = [
    isMoney(lateFee) && `a late fee of ${wholeAmount(lateFee)}`,
    isMoney(dailyFee) &&
      `a late fee of ${wholeAmount(dailyFee)} for each day after that until the rent is paid`,
  ].filter((fee) => fee !== false);
  return [
    {
      title: 'Rent',
      blocks: [
        text(
          `Rent is ${amountOr(rent)} a month. It is due on the ${day} of each month. If the first or last month isn’t a whole one, Tenant pays for the days in it.`,
        ),
        text(
          `Tenant pays by ${orBlank(payHow)}, so that there is always a record, and not in cash. Payments go to ${orBlank(payTo)}.`,
        ),
      ],
    },
    {
      title: 'Paying late',
      blocks: [
        ...(fees.length > 0
          ? [
              text(
                `If any part of the rent is still unpaid ${grace} full days after the day it was due, Tenant pays ${fees.join(', and ')}. All late fees for one month together never come to more than ${mostPercent(facts)}% of that month’s rent.`,
              ),
            ]
          : [text('There is no late fee.')]),
        text('If the bank returns a payment, Tenant pays Landlord a fee of $30 and makes the payment again.'),
      ],
    },
    {
      title: 'Deposit',
      blocks: isMoney(deposit)
        ? [
            text(
              `Tenant pays a deposit of ${wholeAmount(deposit)} before moving in. It isn’t rent, and Tenant may not hold back the last month’s rent because of it.`,
            ),
            text(
              'Landlord returns the deposit within 30 days after Tenant has moved out and has given Landlord a new address in writing. Landlord may take out unpaid rent, fees that Tenant owes under this lease, and the cost of repairing damage. Normal wear and tear is never taken out. If Landlord keeps any of it, Tenant gets the rest with a written list of what was taken out and why.',
            ),
            legal(
              'If Tenant moves out in breach of this lease, Landlord may take the reasonable cost of rekeying the locks out of the deposit.',
            ),
          ]
        : [text('There is no deposit.')],
    },
  ];
}

const LIVING_HERE = {
  never: 'Nobody smokes or vapes in the home or on the land around it.',
  outside: 'Nobody smokes or vapes inside. Outside is fine, away from doors and windows.',
};

const YARD = {
  tenant: 'Mow and water the yard, and keep it the way the city and any owners’ association want it.',
  landlord: 'Leave the mowing to Landlord, and keep the yard clear for it.',
  none: false,
} as const;

function livingParts(answers: Answers): { title: string; blocks: Block[] }[] {
  const { tenantPays, landlordPays, smoking, pets, yard, emergencyPhone, insurance } = answers;
  return [
    {
      title: 'Utilities',
      blocks: [
        text(
          `Tenant sets up and pays for ${orBlank(tenantPays)}, and keeps them on for the whole lease.${landlordPays?.trim() ? ` Landlord pays for ${landlordPays.trim()}.` : ''}`,
        ),
      ],
    },
    {
      title: 'Living in the home',
      blocks: [
        list(
          'The home is for living in. Working from home is fine when it brings no customers and breaks no rule.',
          'Everyone there follows the law, and the rules of an owners’ association that Tenant has a copy of.',
          'Everyone lets the neighbors live in peace.',
          LIVING_HERE[smoking as keyof typeof LIVING_HERE] ?? LIVING_HERE.never,
          'Tenant doesn’t rent out any part of the home, not even for a night, and doesn’t pass this lease on to someone else without Landlord’s written yes.',
        ),
      ],
    },
    {
      title: 'Pets',
      blocks: [
        text(
          pets === 'agreement'
            ? 'Only the pets in the pet agreement may live in the home. That agreement is part of this lease.'
            : 'No pets, not even for a visit, until both sides have signed a pet agreement.',
        ),
        text(
          'An animal that helps a person with a disability is not a pet. Tenant can ask for one at any time, and no pet deposit, fee, or rent applies to it.',
        ),
      ],
    },
    {
      title: 'Looking after the home',
      blocks: [
        list(
          'Keep it clean, and take out the trash.',
          'Tell Landlord right away about a leak, mold, or anything that stops working. Waiting makes it worse.',
          'Change the air filters at least every 3 months.',
          YARD[yard as keyof typeof YARD] ?? YARD.tenant,
          'Ask first, and get a written yes, before painting, drilling big holes, or changing anything that stays.',
          'Pay for damage that Tenant, the people who live there, or their guests cause, beyond normal wear and tear.',
        ),
      ],
    },
    {
      title: 'Repairs',
      blocks: [
        text(
          `Tenant asks for repairs in writing, at the address or email in this lease where notices go. In an emergency, Tenant calls ${orBlank(emergencyPhone)} at any hour.`,
        ),
        text(
          'Landlord makes a diligent effort to repair what materially affects the physical health or safety of an ordinary tenant, and to keep hot water at 120 °F or more, once Tenant has asked for it and is not behind on the rent. That doesn’t cover what Tenant, someone who lives there, or a guest broke, unless it was normal wear and tear.',
        ),
        legal(
          'Tenant’s remedies: if Landlord is liable under Section 92.056 of the Texas Property Code because such a condition was not repaired, Tenant may (1) end this lease; (2) have the condition repaired as Section 92.0561 allows; (3) take the cost of that repair out of the rent as Section 92.0561 allows, without going to court first; and (4) ask a court for the remedies in Section 92.0563. Those sections say which notices Tenant has to give first and how long Landlord has. Seven days is presumed to be a reasonable time. A tenant who ends the lease this way gets back the rent for the days after that and the deposit as the law says, and may not use the repair remedies as well.',
        ),
      ],
    },
    {
      title: 'Smoke alarms',
      blocks: [
        text(
          'Landlord tests every smoke alarm when Tenant moves in. After that, Tenant puts in new batteries, and tells Landlord right away when an alarm doesn’t work.',
        ),
        legal(
          'Tenant must not disconnect or intentionally damage a smoke alarm, or remove its battery without immediately putting in a working one. Tenant may have to pay damages, civil penalties, and attorney’s fees under Section 92.2611 of the Texas Property Code for not following this notice.',
        ),
      ],
    },
    {
      title: 'Locks',
      blocks: [
        text(
          'Landlord rekeys the outside locks no later than 7 days after Tenant moves in, and pays for it. Tenant can ask for more rekeying at any time, and pays for that. Only Landlord changes the locks.',
        ),
        legal(
          'Tenant pays for repairing or replacing a lock, latch, or other security device that Tenant, a member of Tenant’s family, someone who lives there, or a guest misused or damaged, but not for normal wear and tear.',
        ),
      ],
    },
    {
      title: 'When Landlord comes in',
      blocks: [
        text(
          'Landlord may come in at reasonable hours to look after the home, repair it, or show it, after telling Tenant at least 24 hours ahead. In an emergency, Landlord may come in right away.',
        ),
      ],
    },
    ...(answers.parking?.trim() ? [{ title: 'PARKING RULES', blocks: [text(answers.parking.trim())] }] : []),
    {
      title: 'Insurance',
      blocks: [
        text(
          `Landlord’s insurance doesn’t cover what Tenant owns. ${
            insurance === 'required'
              ? 'Tenant keeps renters insurance for as long as this lease lasts, and shows Landlord proof of it when asked.'
              : 'Tenant should have renters insurance.'
          }`,
        ),
      ],
    },
  ];
}

const ENDING_PARTS: { title: string; blocks: Block[] }[] = [
  {
    title: 'Fire, storm, and other damage',
    blocks: [
      text(
        'If the home is damaged by something that insurance covers, Section 92.054 of the Texas Property Code says when the repairs have to start, who may end this lease, and whether the rent goes down.',
      ),
    ],
  },
  {
    title: 'Leaving early',
    blocks: [
      text(
        'A tenant who leaves before the lease ends still owes the rent until it ends, or until someone new pays it. Landlord makes a reasonable effort to find someone new.',
      ),
      legal(
        'Tenants may have special statutory rights to terminate the lease early in certain situations involving family violence or a military deployment or transfer.',
      ),
      legal(
        'Tenants may have special statutory rights to terminate the lease early in certain situations involving certain sexual offenses or stalking.',
      ),
    ],
  },
  {
    title: 'If someone breaks this lease',
    blocks: [
      text(
        'If Tenant doesn’t pay the rent or breaks this lease in another way, Landlord may end Tenant’s right to live in the home. Landlord gives at least 3 days’ written notice, in the form that Texas law asks for, before filing an eviction case. Until a court decides, Landlord doesn’t change the locks, cut off the utilities, or keep what Tenant owns.',
      ),
      text(
        'If the two go to court over this lease, the side that wins may get its reasonable attorney’s fees and court costs from the other.',
      ),
    ],
  },
  {
    title: 'Moving out',
    blocks: [
      text(
        'Tenant leaves the home empty and clean, gives back every key and remote, and gives Landlord a new address in writing. A tenant who stays after the lease has ended owes rent for each day until everyone is out.',
      ),
    ],
  },
];

function contacts(answers: Answers, facts: PaperFacts): Block[] {
  const { landlord, landlordAddress, landlordEmail, emailCounts } = answers;
  const emails = facts.tenants.flatMap(({ name, email }) => (email ? [[name, email]] : [])) as [
    string,
    string,
  ][];
  return [
    text(
      emailCounts === 'no'
        ? 'Notices are in writing, on paper. They are handed over or mailed.'
        : 'Notices are in writing. Both sides agree that email counts, also for a notice to vacate or to pay rent or vacate, when it goes to the address below. Either side can give the other a new address in writing.',
    ),
    {
      kind: 'facts',
      rows: [
        ['Landlord, who owns the home', landlord ?? ''],
        ['Landlord’s address', landlordAddress ?? ''],
        ['Landlord’s email', landlordEmail ?? ''],
        ...(emails.length > 0 ? emails : [['Tenant’s email', ''] as [string, string]]),
      ],
    },
  ];
}

const LEAD_WARNING =
  'Housing built before 1978 may contain lead-based paint. Lead from paint, paint chips, and dust can pose health hazards if not managed properly. Lead exposure is especially harmful to young children and pregnant women. Before renting pre-1978 housing, lessors must disclose the presence of known lead-based paint and/or lead-based paint hazards in the dwelling. Lessees must also receive a federally approved pamphlet on lead poisoning prevention.';

/** The warning is the government's own wording, from 40 CFR 745.113(b)(1). */
function leadNotice(answers: Answers): Block[] {
  const { leadKnown, leadReports } = answers;
  return [
    { kind: 'page', title: 'Notice about lead paint' },
    { kind: 'facts', rows: [['The home', answers.address ?? '']] },
    { kind: 'heading', text: 'Lead Warning Statement' },
    text(LEAD_WARNING),
    { kind: 'heading', text: 'What Landlord knows' },
    {
      kind: 'boxes',
      items: [
        {
          text: 'Landlord has no knowledge of lead-based paint or lead-based paint hazards in the home.',
          isTicked: leadKnown === 'no',
        },
        {
          text: 'Landlord knows of lead-based paint or lead-based paint hazards in the home. Where they are, how Landlord knows, and what shape the paint is in:',
          isTicked: leadKnown === 'yes',
        },
      ],
    },
    ...(leadKnown === 'yes' ? [{ kind: 'room' as const, lines: 3 }] : []),
    {
      kind: 'boxes',
      items: [
        {
          text: 'Landlord has no records or reports about lead-based paint or lead-based paint hazards in the home.',
          isTicked: leadReports === 'no',
        },
        {
          text: `Landlord has given Tenant every record and report that Landlord has: ${BLANK}${BLANK}${BLANK}`,
          isTicked: leadReports === 'yes',
        },
      ],
    },
    { kind: 'heading', text: 'What Tenant got' },
    text(
      'Tenant has received the information above, copies of every record and report it lists, and the booklet “Protect Your Family From Lead in Your Home”.   Tenant’s initials: ______ ______',
    ),
    text('Everyone who signs says that what they stated here is true, as far as they know.'),
    signedByBoth(answers),
  ];
}

export const LEASE: PaperForm = {
  title: t`Lease`,
  about: t`The whole agreement for a home in Texas, with the notices that the law wants in it`,
  when: 'moving_in',
  questions,
  problems,
  tips: [
    {
      text: t`Give the tenants a complete copy within 3 business days after the last signature.`,
      ...texasLaw('92.024'),
    },
    FLOOD_TIP,
    {
      text: t`For a home built before 1978, hand over EPA’s booklet before anyone signs, and keep the signed lead page for 3 years.`,
      cite: '40 CFR 745.113',
      url: EPA_BOOKLET,
    },
    {
      text: t`Rekey the outside locks within 7 days after they move in.`,
      ...texasLaw('92.156'),
    },
    { text: t`Test every smoke alarm on the day they move in.`, ...texasLaw('92.258') },
    { text: t`Cities can add rules of their own. Look on your city’s website for the ones about rentals.` },
  ],
  write(answers, facts) {
    const { address, others, comesWith, landlord } = answers;
    return {
      title: 'Residential lease',
      blocks: [
        text(
          `This lease is between ${orBlank(landlord)} (“Landlord”) and ${tenantsOf(answers)} (“Tenant”, which means everyone who signs as a tenant). Each of them owes the whole rent and everything else in this lease, and not only a share.`,
        ),
        ...numbered([
          {
            title: 'The home',
            blocks: [
              {
                kind: 'facts',
                rows: [
                  ['Address', address ?? ''],
                  ['Comes with', comesWith ?? ''],
                  ['Who else lives there', others ?? ''],
                ],
              },
              text(
                'Nobody else moves in without Landlord’s written yes, except a child who is born or joins the family. A guest who stays for more than 14 days in 6 months counts as moving in.',
              ),
            ],
          },
          { title: 'How long', blocks: term(answers) },
          ...rentParts(answers, facts),
          ...livingParts(answers),
          ...ENDING_PARTS,
          { title: 'Notices', blocks: contacts(answers, facts) },
          ...(answers.special?.trim() ? [{ title: 'What else we agreed on', blocks: special(answers) }] : []),
          {
            title: 'The rest',
            blocks: [
              text(
                'This lease and the pages signed with it are the whole agreement. A change counts once both sides have signed it. If one part turns out not to be valid, the others still are. Texas law applies, and nothing here takes away a right that Texas law says a tenant or a landlord can’t give up.',
              ),
              text(
                'Landlord gives Tenant a complete copy no later than the third business day after everyone has signed.',
              ),
            ],
          },
        ]),
        signedByBoth(answers),
        ...floodNotice(answers),
        ...(mayHaveLead(facts) ? leadNotice(answers) : []),
      ],
    };
  },
};
