import { listOf } from '../format.ts';
import { t } from '../translate.ts';
import type { Answers, Block, PaperFacts, Question, Tip } from './paper.ts';
import { namesIn, orBlank, signers, texasLaw } from './paper.ts';

type Ask = (facts: PaperFacts) => Question;

export const askLandlord: Ask = ({ landlord }) => ({
  id: 'landlord',
  label: t`Landlord`,
  type: 'text',
  usual: landlord,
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

export const tenantsOf = (answers: Answers): string =>
  answers.tenants?.trim() ? listOf(namesIn(answers.tenants)) : orBlank('');

export const signedByBoth = (answers: Answers): Block => ({
  kind: 'signatures',
  people: [
    ...signers(namesIn(answers.tenants), 'Tenant'),
    { name: answers.landlord?.trim() ?? '', role: 'Landlord' },
  ],
});

export const special = (answers: Answers): Block[] =>
  answers.special?.trim() ? [{ kind: 'text', text: answers.special.trim() }] : [];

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
