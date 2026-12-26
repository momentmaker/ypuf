import { t } from '../translate.ts';
import {
  amountOrBlank,
  askSpecial,
  askWhoAndWhere,
  isNone,
  landlordOf,
  signedByBoth,
  tenantsOf,
  withSpecial,
} from './common.ts';
import {
  type Answers,
  type Block,
  linesIn,
  orLongBlank,
  type PaperForm,
  type Question,
  texasLaw,
} from './paper.ts';

const text = (words: string): Block => ({ kind: 'text', text: words });

/** `id` is where the list of pets goes. In a lease, "pets" already asks whether there are any. */
export const askAboutPets = (id: 'pets' | 'petList'): Question[] => [
  {
    id,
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
];

/** Everything but the signatures. */
export function petAgreement(answers: Answers, pets: string | undefined): Block[] {
  const { address, petDeposit, petFee, petRent } = answers;
  const costs = [
    !isNone(petDeposit) &&
      `${amountOrBlank(petDeposit)} more deposit. It is part of the lease’s deposit, and goes back by the same rules.`,
    !isNone(petFee) && `A one-time fee of ${amountOrBlank(petFee)}, which doesn’t go back.`,
    !isNone(petRent) && `${amountOrBlank(petRent)} more rent a month, due together with the rent.`,
  ].filter((cost) => cost !== false);
  return [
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
  ];
}

export const PETS: PaperForm = {
  title: t`Pet agreement`,
  about: t`For a pet that comes later. In a new lease, just say yes to pets`,
  when: 'moving_in',
  questions: (facts) => [...askWhoAndWhere(facts), ...askAboutPets('pets'), askSpecial(facts)],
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
  write: (answers) => ({
    title: 'Pet agreement',
    blocks: [...petAgreement(answers, answers.pets), ...withSpecial(answers, 7), signedByBoth(answers)],
  }),
};
