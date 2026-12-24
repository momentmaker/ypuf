import { placeWords } from './buildings.ts';
import { asDone, dayName, dayOf } from './format.ts';
import type { Home, Need } from './home.ts';
import { dollars, fromCents, toCents } from './money.ts';
import { mailLines, needPath, needWords } from './need-words.ts';
import { t } from './translate.ts';

/** Where most of Texas is. For whoever's own time zone isn't known. */
export const HOME_TIME_ZONE = 'America/Chicago';

/** Managers charge different amounts, so the words always say how much this one takes. */
export const MANAGER_PERCENT = 10;

export interface Listed<Line> {
  /** How many there are. `lines` holds the first of them. */
  count: number;
  lines: Line[];
}

export interface RentLine {
  /** The payment. */
  id: string;
  leaseId: string;
  who: string;
  place: string;
  amount: string;
  on: string;
}

export interface SpentLine {
  /** The expense, or the first part of a payment that has several. */
  id: string;
  what: string;
  /** Null when it was for all of the rentals. */
  place: string | null;
  amount: string;
  on: string;
}

export interface RepairLine {
  id: string;
  title: string;
  place: string;
  /** Null when it was reported in these days and isn't fixed. */
  doneOn: string | null;
  cost: string | null;
}

export interface AgentLine {
  id: string;
  agent: string;
  /** What it did, the way the activity log says it. */
  summary: string;
  /** The house rule that let it go ahead without asking. */
  houseRule: string | null;
  at: string;
}

export interface OpenAt {
  propertyId: string;
  place: string;
  needs: Need[];
}

/** Seven days of the person's rentals, and what is open now. */
export interface WeekReport {
  from: string;
  through: string;
  rent: Listed<RentLine> & { total: string };
  spent: Listed<SpentLine> & { total: string };
  repairs: Listed<RepairLine>;
  agents: Listed<AgentLine>;
  open: OpenAt[];
  mailbox: Home['mailbox'];
  /** Null when the person doesn't get it by email. */
  email: { to: string; timeZone: string; nextAt: string } | null;
}

/** Such as "$3,700.00 came in, and $240.00 went out." */
export function moneyWords({ rent, spent }: Pick<WeekReport, 'rent' | 'spent'>): string {
  const isIn = rent.count > 0;
  const isOut = spent.count > 0;
  if (isIn && isOut) return t`${dollars(rent.total)} came in, and ${dollars(spent.total)} went out.`;
  if (isIn) return t`${dollars(rent.total)} came in, and nothing went out.`;
  return isOut ? t`${dollars(spent.total)} went out. No rent came in.` : t`No money came in or went out.`;
}

export const managerCut = (rent: string): string =>
  fromCents(Math.round((toCents(rent) * MANAGER_PERCENT) / 100));

/** What doing it yourself was worth. Null in a week without rent. */
export function managerWords({ rent }: Pick<WeekReport, 'rent'>): string | null {
  if (rent.count === 0) return null;
  return t`A manager who takes ${MANAGER_PERCENT}% would have kept ${dollars(managerCut(rent.total))} of the rent.`;
}

export interface ReportRow {
  key: string;
  what: string;
  about: string;
  amount: string | null;
  /** Where to see it. */
  path: string | null;
}

export interface ReportSection {
  title: string;
  /** These wait for the person. */
  isOpen: boolean;
  rows: ReportRow[];
  /** How many more there are than the rows show. */
  more: number;
}

function openRows({ open, mailbox }: WeekReport, today: string, timeZone?: string): ReportRow[] {
  const atHomes = open.flatMap(({ propertyId, place, needs }) =>
    needs.map((need) => {
      const { what, amount, when } = needWords(need, today, timeZone);
      return {
        key: `${need.kind} ${need.id}`,
        what,
        about: [place, when].filter(Boolean).join(t`, `),
        amount,
        path: needPath(need, propertyId),
      };
    }),
  );
  const inMail = mailLines(mailbox).map((line) => ({
    key: line,
    what: line,
    about: t`In your mailbox`,
    amount: null,
    path: '/mailbox',
  }));
  return [...atHomes, ...inMail];
}

/** The report in words, for the page and the email. What has nothing in it is left out. */
export function reportSections(report: WeekReport, today: string, timeZone?: string): ReportSection[] {
  const { rent, spent, repairs, agents } = report;
  const more = ({ count, lines }: Listed<unknown>) => count - lines.length;
  const sections: ReportSection[] = [
    { title: t`Open now`, isOpen: true, rows: openRows(report, today, timeZone), more: 0 },
    {
      title: t`Rent that came in`,
      isOpen: false,
      rows: rent.lines.map(({ id, leaseId, who, place, amount, on }) => ({
        key: id,
        what: who,
        about: `${placeWords(place)}, ${dayName(on, today)}`,
        amount: dollars(amount),
        path: `/leases/${leaseId}`,
      })),
      more: more(rent),
    },
    {
      title: t`What you spent`,
      isOpen: false,
      rows: spent.lines.map(({ id, what, place, amount, on }) => ({
        key: id,
        what,
        about: `${place ?? t`All rentals`}, ${dayName(on, today)}`,
        amount: dollars(amount),
        path: '/expenses',
      })),
      more: more(spent),
    },
    {
      title: t`Repairs`,
      isOpen: false,
      rows: repairs.lines.map(({ id, title, place, doneOn, cost }) => ({
        key: id,
        what: title,
        about: `${placeWords(place)}, ${doneOn === null ? t`new` : t`fixed ${dayName(doneOn, today)}`}`,
        amount: cost === null ? null : dollars(cost),
        path: `/repairs/${id}`,
      })),
      more: more(repairs),
    },
    {
      title: t`What your AI did`,
      isOpen: false,
      rows: agents.lines.map(({ id, agent, summary, houseRule, at }) => ({
        key: id,
        what: asDone(summary),
        about: `${agent}${houseRule === null ? '' : t`, by your house rules`}, ${dayName(dayOf(at, timeZone), today)}`,
        amount: null,
        path: null,
      })),
      more: more(agents),
    },
  ];
  return sections.filter(({ rows }) => rows.length > 0);
}

/** How many things wait for the person. */
export const openCount = (sections: ReportSection[]): number =>
  sections.find(({ isOpen }) => isOpen)?.rows.length ?? 0;
