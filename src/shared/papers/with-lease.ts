import { daysAfter, longDate, monthsAfter, ordinal } from '../dates.ts';
import { plural, t } from '../translate.ts';
import {
  amountOrBlank,
  askAddress,
  askLandlord,
  askSpecial,
  askTenants,
  askTerm,
  askWhoAndWhere,
  datesProblem,
  FLOOD_QUESTIONS,
  floodNotice,
  isNone,
  landlordLine,
  landlordOf,
  landlordSigns,
  signedByBoth,
  special,
  tenantsOf,
} from './common.ts';
import {
  BLANK,
  type Block,
  isEmptyForm,
  linesIn,
  namesIn,
  orLongBlank,
  type PaperFacts,
  type PaperForm,
  signers,
  texasLaw,
} from './paper.ts';

const text = (words: string): Block => ({ kind: 'text', text: words });
const day = (date: string | undefined): string => (date ? longDate(date) : BLANK);
export const PETS: PaperForm = {
  title: t`Pet agreement`,
  about: t`Which pets may live there, what that costs, and who cleans up`,
  when: 'moving_in',
  questions: (facts) => [
    ...askWhoAndWhere(facts),
    {
      id: 'pets',
      label: t`The pets`,
      hint: t`One on each line: what kind, breed, name, age, and weight`,
      type: 'long',
      usual: '',
    },
    {
      id: 'petDeposit',
      isForAll: true,
      label: t`More deposit`,
      hint: t`They get it back like the rest of the deposit. 0 for none.`,
      type: 'amount',
      usual: '',
    },
    {
      id: 'petFee',
      isForAll: true,
      label: t`One-time fee`,
      hint: t`You keep it. 0 for none.`,
      type: 'amount',
      usual: '',
    },
    {
      id: 'petRent',
      isForAll: true,
      label: t`Pet rent a month`,
      hint: t`0 for none`,
      type: 'amount',
      usual: '',
    },
    askSpecial(facts),
  ],
  tips: [
    {
      text: t`An animal that helps with a disability isn’t a pet. Don’t use this paper for one, and don’t charge for it.`,
      cite: '42 USC 3604(f)',
      url: 'https://www.law.cornell.edu/uscode/text/42/3604',
    },
    {
      text: t`Call it a deposit only if they can get it back. Whatever you name it, money that secures the lease follows the rules for deposits.`,
      ...texasLaw('92.102'),
    },
  ],
  write(answers) {
    const { address, pets, petDeposit, petFee, petRent } = answers;
    const costs = [
      !isNone(petDeposit) &&
        `${amountOrBlank(petDeposit)} more deposit. It is part of the lease’s deposit, and goes back by the same rules.`,
      !isNone(petFee) && `A one-time fee of ${amountOrBlank(petFee)}, which doesn’t go back.`,
      !isNone(petRent) && `${amountOrBlank(petRent)} more rent a month, due together with the rent.`,
    ].filter((cost) => cost !== false);
    return {
      title: 'Pet agreement',
      blocks: [
        text(
          `This agreement between ${landlordOf(answers)} (“Landlord”) and ${tenantsOf(answers)} (“Tenant”) is part of the lease for ${orLongBlank(address)}.`,
        ),
        { kind: 'heading', text: '1. Which pets' },
        text('Only these pets may live in the home:'),
        linesIn(pets).length > 0 ? { kind: 'list', items: linesIn(pets) } : { kind: 'room', lines: 3 },
        text(
          'Another pet, or a new one in place of these, needs a new agreement first. That goes for visiting pets, too.',
        ),
        { kind: 'heading', text: '2. What it costs' },
        costs.length > 0 ? { kind: 'list', items: costs } : text('Nothing extra.'),
        { kind: 'heading', text: '3. What Tenant takes care of' },
        {
          kind: 'list',
          items: [
            'Picks up after the pet right away, inside and out.',
            'Keeps it on a leash or in a carrier outside the home and the fenced yard.',
            'Keeps up its shots and any license that the city asks for.',
            'Keeps it from bothering the neighbors, with noise or in any other way.',
            'Deals with fleas and ticks right away, and pays for the treatment.',
            'Keeps it in a crate, a closed room, or away from home when Landlord or a repair person comes.',
          ],
        },
        { kind: 'heading', text: '4. Damage and harm' },
        text(
          'Tenant pays for everything the pet damages, stains, or leaves a smell in, also when that is more than the deposit. If the pet hurts someone or breaks something that belongs to someone else, that is up to Tenant and not Landlord.',
        ),
        { kind: 'heading', text: '5. If it doesn’t work out' },
        text(
          'If these rules are broken, Landlord writes to Tenant about it. If that isn’t put right within 7 days, Landlord may ask Tenant to find the pet another home, and keeping it anyway breaks the lease. For a pet that has hurt someone, Landlord doesn’t have to wait.',
        ),
        { kind: 'heading', text: '6. Animals that help' },
        text(
          'This agreement is not for an animal that helps a person with a disability. None of these costs apply to one.',
        ),
        ...withSpecial(answers, 7),
        signedByBoth(answers),
      ],
    };
  },
};

const withSpecial = (answers: Readonly<Record<string, string>>, place: number): Block[] => {
  const blocks = special(answers);
  return blocks.length === 0
    ? []
    : [{ kind: 'heading', text: `${place}. What else we agreed on` }, ...blocks];
};

export const GUARANTY: PaperForm = {
  title: t`Lease guaranty`,
  about: t`Someone else promises to pay if the tenants don’t`,
  when: 'moving_in',
  questions: (facts) => [
    { id: 'guarantor', label: t`Who promises`, type: 'text', usual: '' },
    { id: 'guarantorAddress', label: t`Their address`, type: 'text', usual: '' },
    { id: 'guarantorContact', label: t`Their phone and email`, type: 'text', usual: '' },
    ...askWhoAndWhere(facts),
    { id: 'startsOn', label: t`First day of the lease`, type: 'date', usual: facts.lease?.startsOn ?? '' },
    { id: 'endsOn', label: t`Last day of the lease`, type: 'date', usual: facts.lease?.endsOn ?? '' },
    { id: 'rent', label: t`Rent a month`, type: 'amount', usual: facts.lease?.rent ?? '' },
    {
      id: 'most',
      label: t`The most they’d pay`,
      hint: t`0 for no limit`,
      type: 'amount',
      usual: '',
    },
  ],
  problems: datesProblem,
  tips: [
    {
      text: t`It only covers the first term. When you renew, ask them to sign again.`,
      ...texasLaw('92.021'),
    },
    { text: t`Give them a copy of the lease before they sign.` },
  ],
  write(answers) {
    const { guarantor, guarantorAddress, guarantorContact, address, startsOn, endsOn, rent, most } = answers;
    return {
      title: 'Lease guaranty',
      blocks: [
        {
          kind: 'facts',
          rows: [
            ['Guarantor', guarantor ?? ''],
            ['Address', guarantorAddress ?? ''],
            ['Phone and email', guarantorContact ?? ''],
            ['The home', address ?? ''],
            ['Tenants', namesIn(answers.tenants).join(', ')],
            ['Landlord', landlordLine(answers)],
            ['The lease', `From ${day(startsOn)} to ${day(endsOn)}, for ${amountOrBlank(rent)} a month`],
          ],
        },
        text(
          `I want ${landlordOf(answers)} to rent this home to ${tenantsOf(answers)}. For that, I promise Landlord this:`,
        ),
        {
          kind: 'list',
          items: [
            'If a tenant doesn’t pay what the lease asks for, I pay it. That means rent, fees, damage, and what it costs to collect them as far as the lease allows.',
            'I pay within 10 days after Landlord asks me in writing. Landlord doesn’t have to take the tenants to court first.',
            'If more than one person signs as a guarantor, each of us owes all of it.',
            isNone(most)
              ? 'There is no limit to what I may have to pay under the lease.'
              : `I never pay more than ${amountOrBlank(most)} for everything together.`,
          ],
        },
        { kind: 'heading', text: 'What I don’t promise' },
        {
          kind: 'list',
          items: [
            'This covers the term above. It doesn’t cover a renewal, the months after the term if the lease just goes on, or a higher rent, unless I sign for that, too.',
            'What is owed for that term is still covered when Landlord asks for it later. So is what it costs if a tenant refuses to leave when the term ends.',
          ],
        },
        text('I have read the lease and got a copy of it. Texas law applies.'),
        {
          kind: 'signatures',
          people: [
            ...signers(namesIn(guarantor), 'Guarantor').slice(0, Math.max(1, namesIn(guarantor).length)),
            ...landlordSigns(answers),
          ],
        },
      ],
    };
  },
};

const upTo = (count: number | null, one: string): string[] => {
  const known = Math.max(1, Math.floor(count ?? 1));
  return known === 1 ? [one] : Array.from({ length: known }, (_, i) => `${one} ${i + 1}`);
};

/** What the walk in ypuf has, and then every other room that a home like this has. */
function roomsOf({ rooms, bedrooms, bathrooms }: PaperFacts): string[][] {
  const usual = [
    'Outside and yard',
    'Entry',
    'Living room',
    'Kitchen',
    ...upTo(bedrooms, 'Bedroom'),
    ...upTo(bathrooms, 'Bathroom'),
    'Laundry',
    'Garage',
  ];
  const known = rooms.map(({ room }) => room.toLowerCase());
  return [
    ...rooms.map((one) => [one.room, one.in, one.out]),
    ...usual.filter((room) => !known.includes(room.toLowerCase())).map((room) => [room, '', '']),
  ];
}

export const CONDITION: PaperForm = {
  title: t`Move-in condition`,
  about: t`What each room looks like on the first day and on the last, so nobody has to remember`,
  when: 'moving_in',
  questions: (facts) => [
    ...askWhoAndWhere(facts),
    { id: 'movedInOn', label: t`Moved in on`, type: 'date', usual: facts.lease?.startsOn ?? '' },
    {
      id: 'returnDays',
      isForAll: true,
      label: t`Days to give it back`,
      hint: t`So that they can find what you missed`,
      type: 'number',
      least: 1,
      most: 31,
      usual: isEmptyForm(facts) ? '' : '7',
    },
  ],
  tips: [
    { text: t`Take photos along the way. In ypuf, open the lease and tap “Start the walk-through”.` },
    {
      text: t`Normal wear and tear never comes out of the deposit, so write down what’s already worn.`,
      ...texasLaw('92.104'),
    },
  ],
  write(answers, facts) {
    const { address, movedInOn, returnDays } = answers;
    const people = signedByBoth(answers);
    return {
      title: 'Move-in and move-out condition',
      blocks: [
        {
          kind: 'facts',
          rows: [
            ['The home', address ?? ''],
            ['Tenants', namesIn(answers.tenants).join(', ')],
            ['Landlord', landlordLine(answers)],
            ['Moved in on', movedInOn ? longDate(movedInOn) : ''],
          ],
        },
        text(
          `Tenant walks through the home and writes down what is worn, stained, broken, or missing. If nothing is, write “fine”. Tenant gives this back to Landlord within ${returnDays ? plural(Number(returnDays), 'day') : `${BLANK} days`} after moving in. For a repair, Tenant also asks the way the lease says.`,
        ),
        { kind: 'table', head: ['Room', 'Moving in', 'Moving out'], rows: roomsOf(facts) },
        { kind: 'heading', text: 'Keys and alarms' },
        {
          kind: 'table',
          head: ['', 'Handed over', 'Given back'],
          rows: ['House keys', 'Mailbox keys', 'Garage remotes', 'Other'].map((one) => [one, '', '']),
        },
        text(
          'Landlord and Tenant tested the smoke alarms on ______________ . How many: ______  How many worked: ______',
        ),
        { kind: 'heading', text: 'Moving in' },
        people,
        { kind: 'heading', text: 'Moving out' },
        people,
      ],
    };
  },
};

const aYearFrom = (start: string): string => daysAfter(monthsAfter(start, 12), -1);

export const RENEWAL: PaperForm = {
  title: t`Lease renewal`,
  about: t`New dates and a new rent on one page. Everything else stays as it was`,
  when: 'staying',
  questions(facts, typed = {}) {
    const { lease, today } = facts;
    const start = lease?.endsOn ? daysAfter(lease.endsOn, 1) : '';
    const aMonthBefore = start === '' ? '' : daysAfter(start, -30);
    return [
      askLandlord(facts),
      askTenants(facts),
      askAddress(facts),
      {
        id: 'leaseFrom',
        label: t`The lease now started on`,
        type: 'date',
        usual: lease?.startsOn ?? '',
      },
      { id: 'startsOn', label: t`New term starts`, type: 'date', usual: start },
      { ...askTerm(facts), usual: 'until' },
      {
        id: 'endsOn',
        label: t`New term ends`,
        type: 'date',
        usual: start === '' ? '' : aYearFrom(start),
      },
      { id: 'rent', label: t`New rent a month`, type: 'amount', usual: lease?.rent ?? '' },
      { id: 'signBy', label: t`Sign by`, type: 'date', usual: aMonthBefore > today ? aMonthBefore : '' },
      {
        id: 'flood',
        label: t`Flood notice`,
        hint: t`It goes with the lease, so a renewal can leave it out.`,
        type: 'choice',
        options: [
          { id: 'no', label: t`They signed one before` },
          { id: 'yes', label: t`Add it` },
        ],
        usual: 'no',
      },
      ...(typed.flood === 'yes' ? FLOOD_QUESTIONS.map((ask) => ask(facts)) : []),
      askSpecial(facts),
    ];
  },
  problems: datesProblem,
  tips: [
    {
      text: t`Give the tenants a complete copy within 3 business days after the last signature.`,
      ...texasLaw('92.024'),
    },
    {
      text: t`Someone who guaranteed the first lease isn’t bound by this one until they sign, too.`,
      ...texasLaw('92.021'),
    },
    {
      text: t`Texas has asked for a flood notice since 2022. If their lease is older and they never signed one, add it here.`,
      ...texasLaw('92.0135'),
    },
  ],
  write(answers, { lease }) {
    const { address, leaseFrom, startsOn, endsOn, term, rent, signBy } = answers;
    const dueDay = lease ? ` It stays due on the ${ordinal(lease.dueDay)}.` : '';
    return {
      title: 'Lease renewal',
      blocks: [
        text(
          `${landlordOf(answers)} (“Landlord”) and ${tenantsOf(answers)} (“Tenant”) go on with the lease for ${orLongBlank(address)} that started on ${day(leaseFrom)}.`,
        ),
        { kind: 'heading', text: '1. The new term' },
        text(
          term !== 'monthly'
            ? `It starts on ${day(startsOn)} and ends on ${day(endsOn)}.`
            : `It starts on ${day(startsOn)} and goes on from month to month. Either side can end it with at least one month’s notice in writing.`,
        ),
        { kind: 'heading', text: '2. The rent' },
        text(`From ${day(startsOn)}, the rent is ${amountOrBlank(rent)} a month.${dueDay}`),
        { kind: 'heading', text: '3. Everything else' },
        text(
          'Everything else in the lease stays the way it is, with the pages that belong to it. Landlord keeps holding the deposit under the same rules. Where this page and the lease say different things, this page counts.',
        ),
        ...withSpecial(answers, 4),
        ...(signBy ? [text(`This offer is good if everyone has signed by ${longDate(signBy)}.`)] : []),
        signedByBoth(answers),
        ...(answers.flood === 'yes' ? floodNotice(answers) : []),
      ],
    };
  },
};
