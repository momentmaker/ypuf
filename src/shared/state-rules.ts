import { daysAfter } from './dates.ts';
import { t } from './translate.ts';

export interface Law {
  /** Such as "Property Code 92.103". */
  cite: string;
  url: string;
}

export interface StateRules {
  name: string;
  /** Checked against the law's own text on this day. */
  checkedOn: string;
  deposit: Law & { days: number; penalty: string };
  rekey: Law & { days: number };
  /** Testing them on the day the tenants move in. */
  alarms: Law;
  lateFee: Law & {
    /** Full days the rent has to be unpaid before any fee. */
    fullDays: number;
    /** The share of the rent that counts as reasonable, for a building with up to four units and for a bigger one. */
    smallPercent: number;
    bigPercent: number;
  };
}

const texasPropertyCode = (section: string): Law => ({
  cite: t`Texas Property Code ${section}`,
  url: `https://statutes.capitol.texas.gov/Docs/PR/htm/PR.92.htm#${section}`,
});

/** Each state is one entry, so that adding one needs no other change. */
export const STATE_RULES: Partial<Record<string, StateRules>> = {
  TX: {
    name: t`Texas`,
    checkedOn: '2026-12-24',
    deposit: {
      ...texasPropertyCode('92.103'),
      days: 30,
      penalty: t`After that, the law presumes bad faith: $100, three times what was kept wrongly, and their lawyer.`,
    },
    rekey: { ...texasPropertyCode('92.156'), days: 7 },
    alarms: texasPropertyCode('92.258'),
    lateFee: { ...texasPropertyCode('92.019'), fullDays: 2, smallPercent: 12, bigPercent: 10 },
  },
};

/** Long enough to think about the rent, and to find someone else. */
export const LEASE_END_NOTICE_DAYS = 90;
const SMALL_BUILDING_UNITS = 4;

export interface LeaseDates {
  state: string;
  startsOn: string;
  endsOn: string | null;
  /** Follows another lease with the same tenants, so nobody moved in. */
  isRenewal: boolean;
  isRenewed: boolean;
  rekeyedOn: string | null;
  movedOutOn: string | null;
  depositCents: number;
  depositSettledOn: string | null;
  /** The day the lease was typed into ypuf. */
  enteredOn: string;
}

export interface Deadline {
  kind: 'deposit' | 'rekey' | 'lease_end';
  due: string;
  /** Null when it isn't the law that sets the date. */
  law: Law | null;
}

/** What the owner has to do about a lease by a certain day, nearest first. */
export function deadlinesOf(lease: LeaseDates, today: string): Deadline[] {
  const rules = STATE_RULES[lease.state];
  const deadlines: Deadline[] = [];
  if (rules && lease.movedOutOn !== null && lease.depositCents > 0 && lease.depositSettledOn === null) {
    const { days, cite, url } = rules.deposit;
    deadlines.push({ kind: 'deposit', due: daysAfter(lease.movedOutOn, days), law: { cite, url } });
  }
  if (rules && !lease.isRenewal && lease.rekeyedOn === null && lease.movedOutOn === null) {
    const { days, cite, url } = rules.rekey;
    const due = daysAfter(lease.startsOn, days);
    const wasOverWhenEntered = due < lease.enteredOn;
    if (!wasOverWhenEntered && lease.startsOn <= today) {
      deadlines.push({ kind: 'rekey', due, law: { cite, url } });
    }
  }
  const isEnding = lease.endsOn !== null && lease.endsOn <= daysAfter(today, LEASE_END_NOTICE_DAYS);
  if (lease.endsOn !== null && isEnding && !lease.isRenewed && lease.movedOutOn === null) {
    deadlines.push({ kind: 'lease_end', due: lease.endsOn, law: null });
  }
  return deadlines.sort((a, b) => a.due.localeCompare(b.due));
}

/** The first day a late fee is allowed for rent that came due on `dueOn`. */
export function lateFeeAllowedFrom(rules: StateRules, dueOn: string): string {
  return daysAfter(dueOn, rules.lateFee.fullDays + 1);
}

/** The most that counts as a reasonable late fee without having to show what being late cost the owner. */
export function reasonableLateFeeCents(rules: StateRules, rentCents: number, unitCount: number): number {
  const { smallPercent, bigPercent } = rules.lateFee;
  return Math.floor((rentCents * (unitCount > SMALL_BUILDING_UNITS ? bigPercent : smallPercent)) / 100);
}
