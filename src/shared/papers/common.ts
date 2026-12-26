import { listOf, wholeAmount } from '../format.ts';
import { toCents } from '../money.ts';
import { t } from '../translate.ts';
import {
  type Answers,
  BLANK,
  type Block,
  linesIn,
  namesIn,
  orLongBlank,
  type PaperFacts,
  type Question,
  signers,
  type Tip,
  texasLaw,
} from './paper.ts';

type Ask = (facts: PaperFacts) => Question;

export const askLandlord: Ask = ({ landlords }) => ({
  id: 'landlord',
  label: t`Landlord`,
  hint: t`Everyone who rents it out, one on each line`,
  type: 'long',
  usual: landlords.join('\n'),
});

export const askTenants: Ask = ({ tenants }) => ({
  id: 'tenants',
  label: t`Tenants`,
  hint: t`Everyone who signs, with commas in between`,
  type: 'text',
  usual: tenants.map(({ name }) => name).join(', '),
});

export const askAddress: Ask = ({ address }) => ({
  id: 'address',
  label: t`Address of the rental`,
  type: 'text',
  usual: address,
});

export const askSpecial: Ask = () => ({
  id: 'special',
  label: t`Anything else you agreed on`,
  hint: t`Have a lawyer read what you add here.`,
  type: 'long',
  usual: '',
});

/** The three that nearly every paper starts with. */
export const askWhoAndWhere = (facts: PaperFacts): Question[] => [
  askLandlord(facts),
  askTenants(facts),
  askAddress(facts),
];

export const tenantsOf = (answers: Answers): string => orLongBlank(listOf(namesIn(answers.tenants)));

/** One on each line, because a company can have a comma or an "and" in its name. */
const landlordsIn = (answers: Answers): string[] => linesIn(answers.landlord);

/** For a line of its own, which can stay empty. */
export const landlordLine = (answers: Answers): string => listOf(landlordsIn(answers));

export const landlordOf = (answers: Answers): string => orLongBlank(landlordLine(answers));

export function landlordSigns(answers: Answers): { name: string; role: string }[] {
  const names = landlordsIn(answers);
  return (names.length > 0 ? names : ['']).map((name) => ({ name, role: 'Landlord' }));
}

export const signedByBoth = (answers: Answers): Block => ({
  kind: 'signatures',
  people: [...signers(namesIn(answers.tenants), 'Tenant'), ...landlordSigns(answers)],
});

/** For a choice that nobody made yet. The paper has a box to tick for each way. */
export const OPEN = { id: '', label: t`Leave it open` };

export const chosen = (answer: string | undefined, ways: Readonly<Record<string, string>>): Block => {
  const way = ways[answer ?? ''];
  return way === undefined
    ? { kind: 'boxes', items: Object.values(ways).map((text) => ({ text, isTicked: false })) }
    : { kind: 'text', text: way };
};

/** An empty amount is a line to write on. Only a 0 means that there is none. */
export const isNone = (amount: string | undefined): boolean =>
  Boolean(amount) && toCents(amount ?? '0') === 0;

export const amountOrBlank = (amount: string | undefined): string =>
  amount ? wholeAmount(amount) : `$${BLANK}`;

/** Whether the lease has a last day, or goes on. */
export const askTerm: Ask = ({ lease }) => ({
  id: 'term',
  label: t`How long`,
  type: 'choice',
  options: [
    { id: 'until', label: t`Until a last day` },
    { id: 'monthly', label: t`From month to month` },
  ],
  usual: lease !== null && lease.endsOn === null ? 'monthly' : 'until',
});

export const datesProblem = ({ startsOn, endsOn, term }: Answers): string[] =>
  term !== 'monthly' && startsOn && endsOn && endsOn <= startsOn
    ? [t`The last day has to come after the first.`]
    : [];

export const special = (answers: Answers): Block[] =>
  answers.special?.trim() ? [{ kind: 'text', text: answers.special.trim() }] : [];

export const withSpecial = (answers: Answers, place: number): Block[] => {
  const blocks = special(answers);
  return blocks.length === 0
    ? []
    : [{ kind: 'heading', text: `${place}. What else we agreed on` }, ...blocks];
};

const tick = (isTicked: boolean) => (isTicked ? '( X )' : '(   )');

const isOrIsNot = (answer: string | undefined) =>
  `${tick(answer === 'yes')} is or ${tick(answer === 'no')} is not`;

export const FLOOD_QUESTIONS: Ask[] = [
  () => ({
    id: 'floodplain',
    label: t`Is it in a 100-year floodplain?`,
    hint: t`FEMA’s flood map says so for any address, for free: msc.fema.gov`,
    type: 'choice',
    options: [
      { id: '', label: t`I haven’t looked yet` },
      { id: 'no', label: t`Not that I know of` },
      { id: 'yes', label: t`Yes` },
    ],
    usual: '',
  }),
  () => ({
    id: 'flooded',
    label: t`Did it flood in the last 5 years?`,
    type: 'choice',
    options: [
      { id: '', label: t`I haven’t looked yet` },
      { id: 'no', label: t`Not that I know of` },
      { id: 'yes', label: t`Yes` },
    ],
    usual: '',
  }),
];

export const FLOOD_TIP: Tip = {
  text: t`The flood notice comes with it. Both of you sign it, before or when you sign the lease.`,
  ...texasLaw('92.0135'),
};

/** The law gives these words, so they stay as they are. */
export const floodNotice = (answers: Answers): Block[] => [
  { kind: 'page', title: 'Notice about floods' },
  { kind: 'facts', rows: [['The home', answers.address ?? '']] },
  {
    kind: 'text',
    text: `Landlord ${isOrIsNot(answers.floodplain)} aware that the dwelling you are renting is located in a 100-year floodplain. If neither box is checked, you should assume the dwelling is in a 100-year floodplain. Even if the dwelling is not in a 100-year floodplain, the dwelling may still be susceptible to flooding. The Federal Emergency Management Agency (FEMA) maintains a flood map on its Internet website that is searchable by address, at no cost, to determine if a dwelling is located in a flood hazard area. Most tenant insurance policies do not cover damages or loss incurred in a flood. You should seek insurance coverage that would cover losses caused by a flood.`,
  },
  {
    kind: 'text',
    text: `Landlord ${isOrIsNot(answers.flooded)} aware that the dwelling you are renting has flooded at least once within the last five years.`,
  },
  signedByBoth(answers),
];
