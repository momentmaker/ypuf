import { readAmount } from '../format.ts';
import { writeIn } from '../translate.ts';
import { APPLICATION, RENTAL_HISTORY } from './before.ts';
import { LEASE } from './lease.ts';
import type { Answers, Paper, PaperFacts, PaperForm, PaperId, Question } from './paper.ts';
import { PAY_OR_VACATE, VACATE } from './trouble.ts';
import { CONDITION, GUARANTY, PETS, RENEWAL } from './with-lease.ts';

/** In the order that a tenancy needs them. */
export const PAPERS: Record<PaperId, PaperForm> = {
  application: APPLICATION,
  rental_history: RENTAL_HISTORY,
  lease: LEASE,
  pets: PETS,
  guaranty: GUARANTY,
  condition: CONDITION,
  renewal: RENEWAL,
  pay_or_vacate: PAY_OR_VACATE,
  vacate: VACATE,
};

/** The laws behind them were read on this day. */
export const PAPERS_CHECKED_ON = '2026-12-25';

/** Texas lets anyone offer forms that clearly say this (Government Code 81.101(c)). It goes on every paper. */
export const NOT_A_LAWYER =
  'Made from a ypuf template. It is not a substitute for the advice of an attorney.';

/** What someone agrees to before the first paper. A new version asks everyone again. */
export const PAPER_TERMS_VERSION = '2026-12-25';

const isDay = (typed: string): boolean =>
  /^[12]\d{3}-\d\d-\d\d$/.test(typed) && new Date(`${typed}T00:00:00Z`).toJSON()?.slice(0, 10) === typed;

/** Null when it isn't an answer to that. Then the paper has the usual one. */
function readAnswer({ type, options }: Question, typed: string): string | null {
  const plain = typed.trim();
  if (type === 'choice') return options?.some(({ id }) => id === plain) ? plain : null;
  if (plain === '' || type === 'text' || type === 'long') return plain;
  if (type === 'amount') return plain.startsWith('-') ? null : readAmount(plain);
  if (type === 'date') return isDay(plain) ? plain : null;
  return /^\d{1,4}$/.test(plain) ? plain : null;
}

/** What somebody typed, on top of what ypuf knows. */
export function answersFor(id: PaperId, facts: PaperFacts, typed: Answers): Answers {
  return Object.fromEntries(
    PAPERS[id].questions(facts).map((question) => {
      const answer = typed[question.id];
      return [question.id, (answer === undefined ? null : readAnswer(question, answer)) ?? question.usual];
    }),
  );
}

/** In English, whatever language the page is in, because it goes to tenants and courts. */
export const writePaper = (id: PaperId, facts: PaperFacts, typed: Answers): Paper =>
  writeIn(null, () => PAPERS[id].write(answersFor(id, facts, typed), facts));
