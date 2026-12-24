import type { Building } from './buildings.ts';
import type { CategoryId } from './categories.ts';
import type { Invitation } from './home.ts';
import type { House } from './house.ts';
import type { ListingGap, ListingWording } from './listings.ts';
import type { Playbook } from './playbook.ts';
import type { Role } from './roles.ts';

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
}

export interface Account {
  user: { id: string; name: string; email: string };
  clusters: Cluster[];
  invitations: Invitation[];
  propertyLimit: number | null;
  propertiesUsed: number;
  storageLimitBytes: number | null;
  storageUsedBytes: number;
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
  category: CategoryId;
  vendor: string | null;
  description: string | null;
  noReceipt: boolean;
  fileCount: number;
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

export interface PropertySummary {
  propertyId: string | null;
  property: string;
  lines: SummaryLine[];
  deductibleTotal: string;
  improvementTotal: string;
}

export interface YearSummary {
  year: number;
  properties: PropertySummary[];
}

export interface Bill {
  id: string;
  clusterId: string;
  propertyId: string;
  title: string;
  category: CategoryId;
  amount: string | null;
  dueOn: string;
  /** Set once the bill is paid. */
  expenseId: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface FileRecord {
  id: string;
  clusterId: string;
  propertyId: string | null;
  expenseId: string | null;
  kind: FileKind;
  name: string;
  contentType: string;
  sizeBytes: number;
  createdAt: string;
  /** Who an emailed receipt says it is from. Anyone can write anything there. Null when it was not emailed. */
  emailedBy: string | null;
}

/** Says which expense or property the file is for. Null when it is waiting to be filed. */
export type ListedFile = FileRecord & { belongsTo: string | null };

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
export interface ApprovalDetail extends Approval {
  clusterId: string;
  propertyId: string | null;
  expense: Expense | null;
  bill: Bill | null;
  file: FileRecord | null;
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
}

export interface ActivityEntry {
  id: string;
  person: string | null;
  agent: string | null;
  operation: string;
  summary: string;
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
