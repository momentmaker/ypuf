import { daysAfter } from './dates.ts';
import { isLeasePaper, mayHaveLead } from './lead.ts';
import type { SignedPaper } from './signing.ts';
import { type Law, STATE_RULES } from './state-rules.ts';

/** In the order that an owner gets to them. */
export const MOVE_IN_STEPS = [
  'booklet',
  'lease',
  'deposit',
  'rent',
  'locks',
  'alarms',
  'walk',
  'keys',
] as const;
export type MoveInWhat = (typeof MOVE_IN_STEPS)[number];

/** What somebody ticked off by hand. The day of new locks is on the lease itself. */
export type MoveInTicks = Partial<Record<Exclude<MoveInWhat, 'locks'>, { on: string; note?: string }>>;

export interface MoveInStep {
  what: MoveInWhat;
  isDone: boolean;
  /** Null when it isn't done, or when ypuf doesn't know the day. */
  doneOn: string | null;
  /** Somebody ticked it off, so it can be taken back. ypuf saw the others by itself. */
  isTicked: boolean;
  /** Such as how many keys. */
  note: string | null;
  /** The paper that is out to be signed, or that everyone has signed. */
  signingId: string | null;
  due: string | null;
  law: Law | null;
}

export interface MoveInFacts {
  state: string;
  startsOn: string;
  /** The day the lease was typed into ypuf. */
  enteredOn: string;
  isRenewal: boolean;
  isRenewed: boolean;
  movedOutOn: string | null;
  yearBuilt: number | null;
  depositCents: number;
  isRentPaid: boolean;
  rekeyedOn: string | null;
  ticks: MoveInTicks;
  /** Papers of this lease that are out or signed, newest first. */
  papers: {
    id: string;
    paper: SignedPaper;
    title: string;
    sentOn: string;
    /** Whether EPA's booklet went along. */
    hasBooklet: boolean;
    isSigned: boolean;
    signedOn: string | null;
  }[];
}

const DAYS_SHOWN = 30;
/** Somebody who moved in longer ago than this lived there before ypuf did. */
const DAYS_TO_TYPE_IT_IN = 7;

const isMovingIn = (facts: MoveInFacts, today: string): boolean =>
  !facts.isRenewal &&
  !facts.isRenewed &&
  facts.movedOutOn === null &&
  facts.startsOn >= daysAfter(facts.enteredOn, -DAYS_TO_TYPE_IT_IN) &&
  today <= daysAfter(facts.startsOn, DAYS_SHOWN);

/** What the owner still has to do for new tenants, and only what these ones need. Empty when nobody is moving in. */
export function moveInSteps(facts: MoveInFacts, today: string): MoveInStep[] {
  if (!isMovingIn(facts, today)) return [];
  const { state, startsOn, depositCents, isRentPaid, rekeyedOn, ticks, papers } = facts;
  const rules = STATE_RULES[state];
  const step = (what: MoveInStep['what'], more: Partial<MoveInStep> = {}): MoveInStep => ({
    what,
    isDone: false,
    doneOn: null,
    isTicked: false,
    note: null,
    signingId: null,
    due: null,
    law: null,
    ...more,
  });
  const known = (what: keyof MoveInTicks, more: Partial<MoveInStep> = {}): MoveInStep => {
    const tick = ticks[what];
    const seen = step(what, more);
    if (seen.isDone || !tick) return seen;
    return { ...seen, isDone: true, isTicked: true, doneOn: tick.on, note: tick.note ?? null };
  };
  const signed = (what: 'lease' | 'walk', isIt: (one: MoveInFacts['papers'][number]) => boolean) => {
    const found = papers.find((one) => isIt(one) && one.isSigned) ?? papers.find(isIt);
    return known(what, found && { isDone: found.isSigned, doneOn: found.signedOn, signingId: found.id });
  };
  const withBooklet = papers.find(({ hasBooklet }) => hasBooklet);
  const booklet = withBooklet && { isDone: true, doneOn: withBooklet.sentOn, signingId: withBooklet.id };
  return [
    ...(mayHaveLead(facts) ? [known('booklet', booklet)] : []),
    signed('lease', isLeasePaper),
    ...(depositCents > 0 ? [known('deposit')] : []),
    known('rent', { isDone: isRentPaid }),
    step('locks', {
      isDone: rekeyedOn !== null,
      isTicked: rekeyedOn !== null,
      doneOn: rekeyedOn,
      due: rules ? daysAfter(startsOn, rules.rekey.days) : null,
      law: rules ? { cite: rules.rekey.cite, url: rules.rekey.url } : null,
    }),
    known('alarms', { due: startsOn, law: rules?.alarms ?? null }),
    signed('walk', ({ paper }) => paper === 'walk'),
    known('keys'),
  ];
}
