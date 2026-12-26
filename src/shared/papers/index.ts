import { readAmount } from '../format.ts';
import { AMOUNT_PATTERN } from '../money.ts';
import { t, writeIn } from '../translate.ts';
import { APPLICATION, RENTAL_HISTORY } from './before.ts';
import { LEASE } from './lease.ts';
import type { Answers, Paper, PaperFacts, PaperForm, PaperId, Question } from './paper.ts';
import { PETS } from './pets.ts';
import { PAY_OR_VACATE, VACATE } from './trouble.ts';
import { CONDITION, GUARANTY, RENEWAL } from './with-lease.ts';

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

/**
 * Texas lets anyone offer forms that clearly say this (Government Code 81.101(c)). The website says it wherever a paper is
 * made. The owner of ypuf decided to leave it off the paper itself.
 */
export const NOT_A_LAWYER =
  'These papers are templates. They are not a substitute for the advice of an attorney.';

/** What someone agrees to before the first paper. A new version asks everyone again. */
export const PAPER_TERMS_VERSION = '2026-12-25';

const isDay = (typed: string): boolean =>
  /^[12]\d{3}-\d\d-\d\d$/.test(typed) && new Date(`${typed}T00:00:00Z`).toJSON()?.slice(0, 10) === typed;

/** Null when it isn't an answer to that. */
function readAnswer(
  { type, options, least = 0, most = Number.POSITIVE_INFINITY }: Question,
  typed: string,
): string | null {
  const plain = typed.trim();
  if (type === 'choice') return options?.some(({ id }) => id === plain) ? plain : null;
  // The first line may be empty on purpose, when the first tenant has no email.
  if (type === 'long') return typed.trimEnd();
  if (plain === '' || type === 'text') return plain;
  if (type === 'date') return isDay(plain) ? plain : null;
  if (type === 'number')
    return /^\d{1,3}$/.test(plain) && Number(plain) >= least && Number(plain) <= most ? plain : null;
  const amount = readAmount(plain);
  return amount !== null && !amount.startsWith('-') && AMOUNT_PATTERN.test(amount) ? amount : null;
}

/** Each starts with what the owner always answers, and otherwise with what ypuf knows. */
export const questionsFor = (id: PaperId, facts: PaperFacts, typed: Answers = {}): Question[] =>
  PAPERS[id].questions(facts, typed).map((question) => {
    const saved = question.isForAll ? facts.saved[question.id] : undefined;
    return saved === undefined ? question : { ...question, usual: saved };
  });

/**
 * What to keep for the next paper: what somebody answered, also when they emptied it on purpose, and never something that
 * only ypuf put there. Nothing about one tenant or one rental.
 */
export function answersForAll(id: PaperId, facts: PaperFacts, typed: Answers): Answers {
  const answered = { ...facts.saved, ...typed };
  const answers = answersFor(id, facts, answered);
  const kept = questionsFor(id, facts, typed).filter(
    (question) => question.isForAll && answered[question.id] !== undefined,
  );
  return Object.fromEntries(kept.map((question) => [question.id, answers[question.id] ?? '']));
}

/** What somebody typed, on top of what ypuf knows. Never an old answer in place of one that ypuf can't read. */
export function answersFor(id: PaperId, facts: PaperFacts, typed: Answers): Answers {
  return Object.fromEntries(
    questionsFor(id, facts, typed).map((question) => {
      const answer = typed[question.id];
      return [question.id, answer === undefined ? question.usual : (readAnswer(question, answer) ?? '')];
    }),
  );
}

/** Answers that aren't on the paper, because nobody could tell what they mean. */
export const unreadIn = (id: PaperId, facts: PaperFacts, typed: Answers): string[] =>
  questionsFor(id, facts, typed).flatMap((question) => {
    const answer = typed[question.id];
    return answer === undefined || readAnswer(question, answer) !== null
      ? []
      : [t`ypuf can’t read “${answer}” under ${question.label}, so it isn’t on the paper.`];
  });

export const problemsWith = (id: PaperId, facts: PaperFacts, typed: Answers): string[] => [
  ...unreadIn(id, facts, typed),
  ...(PAPERS[id].problems?.(answersFor(id, facts, typed)) ?? []),
];

/** In English, whatever language the page is in, because it goes to tenants and courts. */
export const writePaper = (id: PaperId, facts: PaperFacts, typed: Answers): Paper =>
  writeIn(null, () => PAPERS[id].write(answersFor(id, facts, typed), facts));
