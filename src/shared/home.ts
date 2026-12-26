import type { Building } from './buildings.ts';
import type { CategoryId } from './categories.ts';
import type { Offer } from './habits.ts';
import type { House } from './house.ts';
import type { Outside } from './outside.ts';
import type { PropertyKind } from './records.ts';
import type { Role } from './roles.ts';
import type { Deadline } from './state-rules.ts';

export interface BillNeed {
  kind: 'bill';
  id: string;
  title: string;
  amount: string | null;
  /** About how much it will be. Null once the amount is known. */
  estimate: string | null;
  due: string;
  category: CategoryId;
  /** ypuf added it and nobody has touched it, such as this year's property tax. */
  isAdded: boolean;
}

/** An improvement with no receipt. The id is the expense's. */
export interface ReceiptNeed {
  kind: 'receipt';
  id: string;
  title: string;
  amount: string;
  due: null;
  spentOn: string;
}

/** Something an agent asked to do. The id is the approval's. */
export interface RequestNeed {
  kind: 'request';
  id: string;
  title: string;
  amount: null;
  /** A moment, not a day: which day that is depends on where the person is. */
  due: string;
  agent: string;
}

/** Something handled on its own page. */
export interface PageNeed {
  kind:
    | 'rent'
    | 'deadline'
    | 'message'
    | 'repair'
    | 'equipment'
    | 'signing'
    | 'application'
    | 'protest'
    | 'hearing';
  id: string;
  /** The lease, repair, paper, application, or property whose page it is on. */
  recordId: string;
  title: string;
  amount: string | null;
  due: string | null;
  /** When it was reported or started. Shown when nothing is due. */
  since: string | null;
  /** Only for late rent. */
  reminder?: ReadyReminder;
  /** Which deadline of a lease it is. */
  about?: Deadline['kind'];
  /** The tenants it's about, by their first names. */
  who?: string[];
  /** Which unit, such as "B". Null when the whole place is one rental. */
  unit?: string | null;
}

/** ypuf offers to do something from now on. The id is what `answer_offer` asks for. */
export interface OfferNeed {
  kind: 'offer';
  id: string;
  /** The bill's title or the store's name. */
  title: string;
  amount: string | null;
  due: null;
  offer: Offer;
}

/** The words for a tenant who is late, to text from the owner's own phone. */
export interface ReadyReminder {
  /** Empty when no tenant has a phone number. */
  phones: { name: string; phone: string }[];
  body: string;
  lastSentAt: string | null;
}

export type Need = BillNeed | ReceiptNeed | RequestNeed | PageNeed | OfferNeed;

/** `waitsUntil` is the day that ypuf brings it up. Null when it needs the owner now. */
export type Asked = Need & { waitsUntil: string | null };

export type AskedBill = Extract<Asked, { kind: 'bill' }>;

/** What puts one thing off. The mailbox is "mailbox". */
export const needKey = ({ kind, id }: Pick<Need, 'kind' | 'id'>): string => `${kind}:${id}`;
export const MAILBOX_KEY = 'mailbox';

/** Something that ypuf or somebody's AI did, in the words of the log. */
export interface Handled {
  id: string;
  summary: string;
  agent: string;
  at: string;
  /** What it put in the books, for somebody who may take that out again. */
  expenseId: string | null;
  /** The bill that wrote itself down. */
  billId: string | null;
}

export interface YearSoFar {
  total: string;
  taxes: string;
  insurance: string;
  repairs: string;
  everythingElse: string;
}

export interface HomeProperty {
  id: string;
  clusterId: string;
  role: Role;
  street: string;
  city: string;
  state: string;
  zip: string;
  kind: PropertyKind;
  building: Building | null;
  nickname: string | null;
  house: House | null;
  /** 0 when the whole place is one rental. */
  unitCount: number;
  /** Nearest deadline first, then the largest amount. */
  needs: Asked[];
  outside: Outside[];
  spent: YearSoFar;
}

export interface Invitation {
  id: string;
  role: Role;
  clusterName: string;
  invitedBy: string | null;
}

/** Records an agent drafted, waiting for a person to check them. */
export interface WaitingDrafts {
  clusterId: string;
  /** Null when more than one agent drafted them. */
  agent: string | null;
  properties: number;
  expenses: number;
}

export interface Home {
  year: number;
  /** In the order they need the owner. Properties that need nothing come last. */
  homes: HomeProperty[];
  mailbox: {
    drafts: WaitingDrafts[];
    unfiledReceipts: number;
    requests: RequestNeed[];
    /** Due soon, and for every property. */
    bills: AskedBill[];
    invitations: Invitation[];
    /** Why the automatic backup keeps failing. Null when it doesn't. */
    backupProblem: string | null;
    /** The owner looks at it another day. Null when it can come up now. Its bills have days of their own. */
    waitsUntil: string | null;
  };
  /** What happened by itself since yesterday, the newest first. */
  handled: Handled[];
  propertyLimit: number | null;
  propertiesUsed: number;
}
