import { type AboutApplicant, type AboutGroup, type AdTerms, HOW_LONG_WORDS } from '../applying.ts';
import { longDate } from '../dates.ts';
import { listOf, wholeAmount } from '../format.ts';
import { writeIn } from '../translate.ts';
import { ACKNOWLEDGMENT, criteria, FAIR_HOUSING, okayWords } from './before.ts';
import { isNone } from './common.ts';
import type { Block, Paper } from './paper.ts';

interface Applied {
  terms: AdTerms;
  me: { name: string; email: string; phone: string; about: AboutApplicant };
  /** Only whoever started it says something for all of them. */
  group: AboutGroup | null;
  /** The other adults. */
  others: string[];
}

const NONE = 'None';

const amount = (dollars: string | null): string => (dollars === null ? NONE : wholeAmount(dollars));

/** One adult's application, filled in on a phone, with the same words as the one to print. */
export const appliedPaper = ({ terms, me, group, others }: Applied): Paper =>
  writeIn(null, () => {
    const { about } = me;
    const { before } = about;
    const { income, rentalHistory, credit, criminal } = terms;
    const extra: Block[] =
      about.more === null
        ? []
        : [
            { kind: 'heading', text: 'Anything I should know' },
            { kind: 'text', text: about.more },
          ];
    return {
      title: 'How I choose who rents this home',
      blocks: [
        {
          kind: 'facts',
          rows: [
            ['The home', terms.address],
            ['Landlord', terms.landlord],
            ['Rent a month', amount(terms.rent)],
            ...(terms.deposit === null
              ? []
              : [['Deposit', amount(terms.deposit)] satisfies [string, string]]),
            ['Application fee', isNone(terms.fee) ? NONE : amount(terms.fee)],
          ],
        },
        { kind: 'text', text: `I look at these things for everyone who applies. ${FAIR_HOUSING}` },
        ...criteria({ income, rentalHistory, credit, criminal }),
        { kind: 'legal', text: ACKNOWLEDGMENT },
        { kind: 'page', title: 'Rental application' },
        { kind: 'heading', text: 'You' },
        {
          kind: 'facts',
          rows: [
            ['Name', me.name],
            ['Phone', me.phone],
            ['Email', me.email],
            ['Applying together with', others.length === 0 ? 'Nobody' : listOf(others)],
            ...(group === null
              ? []
              : ([
                  ['People who would live there, with children', String(group.people)],
                  [
                    'When you’d like to move in',
                    group.moveInOn === null ? 'Any day' : longDate(group.moveInOn),
                  ],
                  ['Pets', group.pets ?? NONE],
                ] satisfies [string, string][])),
          ],
        },
        { kind: 'heading', text: 'Where you live now' },
        {
          kind: 'facts',
          rows: [
            ['Address', about.address],
            ['For how long', HOW_LONG_WORDS[about.livedThere]],
            ['Rent a month', amount(about.rentNow)],
            ['Landlord', about.landlord ?? NONE],
            ...(about.leaving === null
              ? []
              : [['Why you’re leaving', about.leaving] satisfies [string, string]]),
            ...(before === null
              ? []
              : ([
                  ['Address before that', before.address],
                  ['Landlord there', before.landlord ?? NONE],
                ] satisfies [string, string][])),
          ],
        },
        { kind: 'heading', text: 'Work and income' },
        {
          kind: 'facts',
          rows: [
            ['A month, before taxes', amount(about.income)],
            ['Where it comes from', about.incomeFrom],
          ],
        },
        ...extra,
        { kind: 'heading', text: 'Your okay' },
        { kind: 'text', text: okayWords(terms.landlord) },
        { kind: 'signatures', people: [{ name: me.name, role: 'Applicant' }] },
      ],
    };
  });
