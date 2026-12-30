import type { HomeRules } from './applying.ts';
import type { EveryMonths } from './bills.ts';
import type { Building } from './buildings.ts';
import type { CategoryId } from './categories.ts';
import type { AssetKind } from './depreciation.ts';
import type { Invitation } from './home.ts';
import type { House } from './house.ts';
import type { Letter } from './letters.ts';
import type { ListingGap, ListingWording } from './listings.ts';
import type { Suggestion } from './matching.ts';
import type { MoveInStep } from './move-in.ts';
import type { Notice } from './notices.ts';
import type { FilledBox, Mark } from './own-papers.ts';
import type { Paper } from './papers/paper.ts';
import type { Playbook } from './playbook.ts';
import type { ReceiptRead } from './receipt-reading.ts';
import type { RentDays, RentEntryKind } from './rent.ts';
import type { PastRent } from './rent-history.ts';
import type { Repair } from './repairs.ts';
import type { Role } from './roles.ts';
import type { Deadline } from './state-rules.ts';
import type { Language } from './translate.ts';

export const PROPERTY_KINDS = [
  'single_family',
  'multi_family',
  'short_term',
  'commercial',
  'land',
  'other',
] as const;

export type PropertyKind = (typeof PROPERTY_KINDS)[number];

export const OWNER_KINDS = ['person', 'llc', 'partnership', 'corporation', 'trust'] as const;

export type OwnerKind = (typeof OWNER_KINDS)[number];

export const FILE_KINDS = ['receipt', 'photo', 'document'] as const;

export type FileKind = (typeof FILE_KINDS)[number];

export interface Cluster {
  id: string;
  name: string;
  role: Role;
  /** Who let this person in. Null for a cluster of their own. */
  sharedBy: string | null;
}

export interface Account {
  user: { id: string; name: string; email: string };
  /** Null until it is known. */
  language: Language | null;
  clusters: Cluster[];
  invitations: Invitation[];
  propertyLimit: number | null;
  propertiesUsed: number;
  storageLimitBytes: number | null;
  storageUsedBytes: number;
  /** Other landlords can compare with what repairs cost here, without names. */
  isSharingPrices: boolean;
  /** Who to write to for more room. Null when nobody runs a help address. */
  contactEmail: string | null;
}

export interface PropertyOwner {
  ownerId: string;
  name: string;
  kind: OwnerKind;
  percent: number;
}

/** One of several rentals at a property, such as one side of a duplex. */
export interface Unit {
  id: string;
  name: string;
  bedrooms: number | null;
  bathrooms: number | null;
  squareFeet: number | null;
}

export interface Property {
  id: string;
  clusterId: string;
  accountId: string | null;
  street: string;
  city: string;
  state: string;
  zip: string;
  county: string | null;
  /** The property type on Schedule E. */
  kind: PropertyKind;
  /** What people call it, such as a townhouse. Null when nobody said, or when `kind` says it all. */
  building: Building | null;
  nickname: string | null;
  bedrooms: number | null;
  bathrooms: number | null;
  squareFeet: number | null;
  yearBuilt: number | null;
  purchasedOn: string | null;
  purchasePrice: string | null;
  /** The land's part of the price. Land is never depreciated. */
  landSharePercent: number | null;
  /** The day it was first ready to rent. Null means the day it was bought. */
  inServiceOn: string | null;
  notes: string | null;
  house: House | null;
  /** Empty when the whole place is one rental. */
  units: Unit[];
  createdAt: string;
  updatedAt: string;
}

export type PropertyWithOwners = Property & { owners: PropertyOwner[] };

export interface Expense {
  id: string;
  clusterId: string;
  propertyId: string | null;
  spentOn: string;
  amount: string;
  /** Decides the tax line. */
  category: CategoryId;
  nameId: string | null;
  /** The owner's own word for it, such as "Pool guy". */
  name: string | null;
  vendor: string | null;
  description: string | null;
  noReceipt: boolean;
  /** Files on the whole payment, when this is one part of it. */
  fileCount: number;
  /** Shared by the parts of one payment. */
  paymentId: string | null;
  paymentTotal: string | null;
  /** Only for an improvement. Null means the day it was paid for. */
  inServiceOn: string | null;
  /** Only for an improvement. Null means part of the building. */
  depreciatesAs: AssetKind | null;
  createdAt: string;
  updatedAt: string;
}

export interface ExpenseList {
  expenses: Expense[];
  /** The count and total cover everything that matches, not only the rows returned. */
  count: number;
  total: string;
}

export interface SummaryLine {
  category: CategoryId;
  label: string;
  scheduleELine: string | null;
  total: string;
}

/** What was spent under one of the owner's own names, or on one tax line without a name. */
export interface NameTotal {
  nameId: string | null;
  /** Set when these have no name. */
  category: CategoryId | null;
  label: string;
  /** The tax lines they are on. One name can be on several. */
  categories: CategoryId[];
  total: string;
}

export interface PropertySummary {
  propertyId: string | null;
  property: string;
  /** The IRS's way of adding it up. */
  lines: SummaryLine[];
  /** The owner's way of adding up the same expenses, largest first. */
  names: NameTotal[];
  deductibleTotal: string;
  improvementTotal: string;
  principalTotal: string;
}

/** One of the owner's own words for what they spend on. */
export interface ExpenseName {
  id: string;
  name: string;
  /** Its usual tax line. */
  category: CategoryId;
  count: number;
  total: string;
  lastUsedOn: string | null;
  /** How many of its expenses are on another tax line. */
  elsewhere: number;
}

export interface YearSummary {
  year: number;
  properties: PropertySummary[];
  /** Taxes and insurance that went out with the loan payments, and are in the books again for the tax form. */
  paidFromEscrow: { propertyId: string; amount: string }[];
}

/** What ypuf needs to split each payment. Leave the rate as the lender writes it, such as "6.625". */
export interface BillLoan {
  rate: string;
  /** What is still owed before this payment. */
  balance: string;
  /** What the lender sets aside out of each payment for property tax and insurance. */
  escrow: string | null;
}

export interface Bill {
  id: string;
  clusterId: string;
  /** Null when it is for every property. */
  propertyId: string | null;
  title: string;
  vendor: string | null;
  category: CategoryId;
  amount: string | null;
  /** About how much it will be. Null once the amount is known. */
  estimate: string | null;
  dueOn: string;
  /** Null for a bill that comes once. */
  everyMonths: EveryMonths | null;
  /** The bank pays it on the due date, so ypuf records it then. */
  paysItself: boolean;
  loan: BillLoan | null;
  /** Set once the bill is paid. */
  expenseId: string | null;
  /** The one before it, whose payment put this one on the list. */
  previousId: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface Tenant {
  name: string;
  email: string | null;
  phone: string | null;
}

export interface Deduction {
  what: string;
  amount: string;
}

export interface Lease {
  id: string;
  clusterId: string;
  propertyId: string;
  /** Such as "Creek house", with the unit if there is one. */
  place: string;
  state: string;
  unitId: string | null;
  unit: string | null;
  tenants: Tenant[];
  startsOn: string;
  /** Null when it goes from month to month. */
  endsOn: string | null;
  rent: string;
  /** What they pay for the month they moved in, when that isn't a whole one. */
  firstRent: string | null;
  /** The same for the month they leave. */
  lastRent: string | null;
  dueDay: number;
  /** The first rent that ypuf expects. */
  countFrom: string;
  graceDays: number;
  deposit: string;
  /** The lease this one follows, with the same tenants. */
  renewsId: string | null;
  renewedById: string | null;
  /** The day the renewal starts, and takes over from this one. */
  renewedOn: string | null;
  /** The day they left the home, noted here or on a lease that renewed this one. */
  leftOn: string | null;
  rekeyedOn: string | null;
  movedOutOn: string | null;
  forwardingAddress: string | null;
  depositSettledOn: string | null;
  /** What the owner kept from the deposit. */
  deductions: Deduction[];
  notes: string | null;
  createdAt: string;
  updatedAt: string;
  /** What the tenants owe today. Negative when they are ahead. */
  balance: string;
  /** The day the oldest unpaid rent or charge came due. */
  openSince: string | null;
  isLate: boolean;
  nextRentOn: string | null;
  /** The rent that came due this month, and how much of it is paid. */
  thisMonth: { due: string; paid: string };
  /** How the last twelve came in, oldest first. Only this lease's, and none from before `countFrom`. */
  lastRents: PastRent[];
  deadlines: Deadline[];
}

export interface RentLine {
  kind: 'rent' | 'late_fee' | 'charge';
  on: string;
  amount: string;
  paid: string;
  note: string | null;
  /** Which days of the month the rent is for. Null for all of them. */
  days: RentDays | null;
}

export interface RentEntry {
  id: string;
  kind: RentEntryKind;
  on: string;
  amount: string;
  note: string | null;
}

export interface Message {
  id: string;
  clusterId: string;
  leaseId: string;
  subject: string;
  body: string;
  /** Email addresses. Empty when no tenant has one. */
  to: string[];
  /** Who a text would go to. Empty when no tenant has a phone number. */
  phones: { name: string; phone: string }[];
  /** Who drafted it, when it wasn't a person. */
  agent: string | null;
  createdAt: string;
  sentAt: string | null;
  sentBy: 'email' | 'self' | null;
  /** It went out as a text, from the owner's phone or their AI's. */
  isText: boolean;
}

/** Move-in and move-out. */
export const MOMENTS = ['in', 'out'] as const;

export type Moment = (typeof MOMENTS)[number];

export interface ConditionNote {
  /** An earlier one when they renewed since. */
  leaseId: string;
  moment: Moment;
  room: string;
  note: string;
}

export interface LeaseDetail extends Lease {
  /** Everything that came due, newest first. */
  ledger: RentLine[];
  /** Payments, fees, charges, and credits, newest first. */
  entries: RentEntry[];
  messages: Message[];
  /** What they got before a court case, newest first. */
  notices: Notice[];
  /** What was handed over when they moved in, for the day it comes back. */
  keys: { on: string; note: string | null } | null;
  /** What to do before and when they move in. Empty when nobody is moving in. */
  moveIn: MoveInStep[];
  /** Where each tenant wrote that they want the deposit, on the paper they signed when they left. */
  newAddresses: { name: string; address: string }[];
  condition: { notes: ConditionNote[]; photos: (FileRecord & { moment: Moment; room: string })[] };
  /** What the law allows for a late fee now. Null when nothing is late, or when the state's rules aren't in ypuf. */
  lateFee: { allowedFrom: string; most: string; cite: string; url: string } | null;
}

export interface BankLineList {
  /** Newest first. */
  lines: BankLineRecord[];
  /** How many still need an answer, even when only part is returned. */
  open: number;
}

export interface RentReceived {
  year: number;
  properties: { propertyId: string; received: string }[];
  total: string;
}

export interface BankLineRecord {
  id: string;
  postedOn: string;
  description: string;
  /** Positive when money came in. */
  amount: string;
  status: 'open' | 'booked' | 'ignored';
  /** What ypuf thinks an open line is. */
  suggestion: Suggestion | null;
  /** What a booked line became, such as "Rent from Dana Ruiz". */
  record: string | null;
  rentEntryId: string | null;
  expenseId: string | null;
}

export interface FileRecord {
  id: string;
  clusterId: string;
  propertyId: string | null;
  expenseId: string | null;
  /** Set on a photo of something that needs fixing. */
  repairId: string | null;
  kind: FileKind;
  name: string;
  contentType: string;
  sizeBytes: number;
  createdAt: string;
  /** The day that a photo was taken, by the clock of its camera. Null when the photo doesn't say. */
  takenOn: string | null;
  /** Who an emailed receipt says it is from. Anyone can write anything there. Null when it was not emailed. */
  emailedBy: string | null;
}

export const DAYS_DELETED_FILES_STAY = 30;
/** Their ids have to fit into one web address. */
export const MOST_IN_ZIP = 100;

/** It can still be put back. */
export interface DeletedFile {
  id: string;
  name: string;
  kind: FileKind;
  contentType: string;
  sizeBytes: number;
  deletedAt: string;
  /** Then it's gone for good, or earlier when its owner needs the room. */
  goneAt: string;
}

/** Says which expense or property the file is for. Null when it is waiting to be filed. */
export type ListedFile = FileRecord & {
  belongsTo: string | null;
  /** What automatic reading made of a receipt. Null when it hasn't read this one. */
  read: ReceiptRead | null;
};

export interface Approval {
  id: string;
  operation: string;
  summary: string;
  agent: string;
  person: string;
  personId: string;
  status: 'pending' | 'approved' | 'rejected' | 'failed' | 'expired';
  failure: string | null;
  createdAt: string;
  expiresAt: string;
  decidedAt: string | null;
}

/** With the records it is about, so the person can see what they are deciding. */
/** For a PDF of the owner's own, `content` is only the page at the end. */
export interface PaperToSend {
  content: Paper;
  emails: Record<string, string>;
  own: { fileId: string; filled: FilledBox[]; marks: Mark[] } | null;
  /** Which edition of EPA's booklet about lead goes along. */
  booklet: string | null;
}

export interface ApprovalDetail extends Approval {
  clusterId: string;
  propertyId: string | null;
  expense: Expense | null;
  bill: Bill | null;
  file: FileRecord | null;
  repair: Repair | null;
  /** Exactly what will be sent, and to whom. */
  message: Message | null;
  /** What the law says about it, when it says something. */
  warning: string | null;
  /** The paper that would go out to be signed, and to which addresses. */
  toSign: PaperToSend | null;
  /** The people it's about, when it's about an application. Only for who may read those. */
  application: { id: string; names: string } | null;
  /** The emails that would answer an application. */
  letters: (Letter & { to: string })[];
  /** A house rule can answer the same question next time. */
  couldBeRule: boolean;
  /** Tenants a text won't reach. Empty for anything that isn't a text. */
  noPhone: string[];
}

export interface Member {
  userId: string;
  name: string;
  email: string;
  role: Role;
  joinedAt: string;
}

export interface MemberList {
  members: Member[];
  invitations: { id: string; email: string; role: Role; createdAt: string }[];
}

export interface Owner {
  id: string;
  name: string;
  kind: OwnerKind;
  propertyCount: number;
}

export interface Agent {
  id: string;
  name: string | null;
  canWrite: boolean;
  connectedAt: string;
  /** Has a login, but hasn't signed in yet. */
  isExpected: boolean;
}

export interface ActivityEntry {
  id: string;
  person: string | null;
  agent: string | null;
  operation: string;
  summary: string;
  /** The house rule that let an agent do it without asking. */
  houseRule: string | null;
  targetId: string;
  before: unknown;
  createdAt: string;
}

export interface UploadLink {
  uploadUrl: string;
  method: 'PUT';
  expiresAt: string;
  maxBytes: number;
  accepts: string[];
}

/** A property an agent found in the owner's records, waiting for a person to add it. */
export type DraftProperty = Pick<Property, 'street' | 'city' | 'state' | 'zip' | 'kind'> &
  Partial<Omit<Property, 'id' | 'clusterId' | 'accountId' | 'units' | 'createdAt' | 'updatedAt'>> & {
    id: string;
    units?: Omit<Unit, 'id'>[];
    /** What the agent calls it. */
    name: string;
    agent: string | null;
    /** The property already in ypuf at the same address. */
    propertyId: string | null;
  };

export interface DraftExpense extends Pick<Expense, 'spentOn' | 'amount' | 'category'> {
  id: string;
  /** Where it came from, such as a row in a spreadsheet. */
  source: string;
  agent: string | null;
  name?: string | null;
  vendor?: string | null;
  description?: string | null;
  noReceipt?: boolean;
  /** As the agent wrote it. Null for a cost shared by every property. */
  property: string | null;
  propertyId: string | null;
  propertyDraftId: string | null;
  /** The same property, day, and amount, in the books or in an earlier draft. Its source is null when it is in the books. */
  duplicateOf: { vendor: string | null; source: string | null } | null;
}

export interface DraftList {
  properties: DraftProperty[];
  expenses: DraftExpense[];
  /** How many more properties the person looking can add. Null for no limit. */
  room: number | null;
}

/** Where a person's automatic backup goes, and how it is doing. The keys are never shown again. */
export interface Backup {
  /** The storage company's address, such as https://s3.us-east-2.amazonaws.com. */
  address: string;
  bucket: string;
  folder: string;
  finishedAt: string | null;
  nextAt: string;
  isRunning: boolean;
  filesSent: number;
  filesWaiting: number;
  /** Why the last try failed. Null when it didn't. */
  problem: string | null;
}

export interface BackupProgress {
  isDone: boolean;
  filesWaiting: number;
  problem: string | null;
}

/** What putting back one cluster of a backup would add. What is in ypuf now always stays as it is. */
export interface BackupLook {
  /** gone: the whole cluster is missing. here: it's still there, and rentals may be missing from it. */
  state: 'gone' | 'here' | 'not_yours';
  rentals: { id: string; street: string; city: string; nickname: string | null; isHere: boolean }[];
  leases: number;
  expenses: number;
  repairs: number;
  files: number;
  /** Stickers that need a new code, because this isn't the ypuf or the person that made the old one. */
  stickersToPrint: number;
  /** ypuf writes to these tenants by itself. That turns off, because it can't know what happened since the backup. */
  stopsMessages: boolean;
  /** Why it can't be put back now. */
  problem: string | null;
}

/** Files whose records are back and whose bytes aren't. */
export interface FilesToCome {
  /** `path` is where each one is in the backup, and `isInBucket` is for a weekly one, which isn't in the ZIP. */
  files: { id: string; path: string; isInBucket: boolean }[];
  /** A bucket is connected. It may be the one with the backup. */
  hasBucket: boolean;
}

/** draft: not up yet. posted: up somewhere. closed: rented, or not for rent after all. */
export const LISTING_STATUSES = ['draft', 'posted', 'closed'] as const;

export type ListingStatus = (typeof LISTING_STATUSES)[number];

export type ListingPhoto = Pick<FileRecord, 'id' | 'name' | 'contentType' | 'sizeBytes'>;

/** One place a listing is, or was, up. */
export interface ListingPost {
  id: string;
  site: string;
  url: string | null;
  postedOn: string;
  takenDownOn: string | null;
}

/** What a listing says that the property already knows. For a unit, these are the unit's own. */
export interface ListingPlace
  extends Pick<
    Property,
    'street' | 'city' | 'state' | 'zip' | 'kind' | 'bedrooms' | 'bathrooms' | 'squareFeet' | 'yearBuilt'
  > {
  /** What people call it, such as "Duplex". */
  type: string;
  hasUnits: boolean;
}

export interface Listing {
  id: string;
  clusterId: string;
  propertyId: string;
  /** Null when the whole place is for rent. */
  unitId: string | null;
  unit: string | null;
  status: ListingStatus;
  headline: string | null;
  description: string | null;
  rent: string | null;
  deposit: string | null;
  availableOn: string | null;
  /** That day is only about when it will be ready. */
  isGuess: boolean;
  leaseMonths: number | null;
  pets: string | null;
  parking: string | null;
  laundry: string | null;
  utilitiesIncluded: string | null;
  otherFacts: string | null;
  contact: string | null;
  createdAt: string;
  updatedAt: string;
  place: ListingPlace;
  /** In the order to show them. */
  photos: ListingPhoto[];
  posts: ListingPost[];
  /** The sign in the yard shows it, and people can apply. */
  isOpen: boolean;
  /** How the owner chooses, once they said so. The same for everyone who applies. */
  rules: HomeRules | null;
  /** What the sign in the yard opens. Null until an ad there took applications once. */
  signUrl: string | null;
}

export interface ListingDetail extends Listing {
  /** What to fix or add before it goes up. */
  gaps: ListingGap[];
  wording: ListingWording[];
}

/** Everything someone needs to post a listing on one site. */
export interface PostingPackage {
  listingId: string;
  address: string;
  headline: string | null;
  description: string | null;
  facts: { label: string; value: string }[];
  /** `url` opens in the browser where the owner is signed in to ypuf. */
  photos: (ListingPhoto & { url: string })[];
  /** All of them in one ZIP, numbered in order. */
  allPhotosUrl: string;
  posts: ListingPost[];
  gaps: ListingGap[];
  wording: ListingWording[];
  playbook: Playbook;
  /** They come before the playbook's own rules. */
  rules: string[];
  afterwards: string;
}

/** Where receipts can be emailed. */
export interface Inbox {
  /** False when whoever runs this ypuf hasn't set up email. */
  isAvailable: boolean;
  address: string | null;
  lastEmailAt: string | null;
}

/** A store whose receipts ypuf files by itself, the way the owner did. */
export interface StoreHabit {
  id: string;
  store: string;
  category: CategoryId;
  name: string | null;
  propertyId: string;
  isOn: boolean;
  /** When it last filed one. */
  lastAt: string | null;
}

export type Chore = 'reminders' | 'visits' | 'freeze' | 'signing' | 'bills';

/** What ypuf does by itself for single bills and stores, and when it last did each kind of thing. */
export interface Habits {
  stores: StoreHabit[];
  bills: { id: string; title: string; propertyId: string | null; dueOn: string }[];
  last: Partial<Record<Chore, string>>;
}
