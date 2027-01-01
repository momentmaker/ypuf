import { downloadZip } from 'client-zip';
import { type EveryMonths, repeatWords } from '../shared/bills.ts';
import { CATEGORIES, CATEGORY_IDS, type CategoryId } from '../shared/categories.ts';
import { EQUIPMENT_KINDS, type EquipmentKind } from '../shared/equipment.ts';
import { fromCents } from '../shared/money.ts';
import type { Tenant } from '../shared/records.ts';
import type { RentEntryKind } from '../shared/rent.ts';
import { JOBS, type JobId } from '../shared/repairs.ts';
import { type Role, roleAllows } from '../shared/roles.ts';
import type { AccountContext } from './context.ts';
import { toCsv } from './csv.ts';
import { type ContentType, FILE_TYPES } from './files.ts';

/** Each of these has a cluster_id column and is exported whole. */
export const CLUSTER_TABLES = [
  'invitations',
  'owners',
  'properties',
  'units',
  'property_owners',
  'property_tax_years',
  'expense_names',
  'expenses',
  'bills',
  'vendors',
  'stickers',
  'repairs',
  'leases',
  'rent_entries',
  'bank_lines',
  'messages',
  'condition_notes',
  'notices',
  'tax_settings',
  'usual_answers',
  'protests',
  'files',
  'equipment',
  'own_papers',
  'signings',
  'signers',
  'listings',
  'listing_photos',
  'listing_posts',
  'yard_signs',
  'applications',
  'applicants',
  'house_rules',
  'house_rule_vendors',
  'habits',
  'approvals',
  'drafts',
  'activity_log',
] as const;

export const TABLES_IN_EXPORT = [
  'user',
  'account_limits',
  'price_sharers',
  'account_languages',
  'receipt_reading',
  'paper_agreements',
  'clusters',
  'memberships',
  ...CLUSTER_TABLES,
  'files_to_come',
];

/** Secrets, short-lived links, what somebody deleted, and what ypuf keeps for its own chores. None of it is the person's own records. */
export const NOT_EXPORTED = [
  'put_off',
  'seen_receipts',
  'session',
  'account',
  'verification',
  'jwks',
  'rateLimit',
  'oauthClient',
  'oauthResource',
  'oauthClientResource',
  'oauthRefreshToken',
  'oauthAccessToken',
  'oauthConsent',
  'oauthClientAssertion',
  'agent_keys',
  'upload_links',
  'deleted_files',
  'trashed_files',
  'weather',
  'rent_lookups',
  'rent_requests',
  'backups',
  'backed_up_files',
  'noting',
  'row_changes',
  'undone_changes',
  'inboxes',
  'report_emails',
  'phones',
  'push_key',
  'reminders',
  'reminder_homes',
  'tax_checks',
  'tax_answers',
  'demo_accounts',
];

type Row = Record<string, string | number | null>;
type ClusterData = { id: string; name: string; role: string; memberships: Row[]; coming: Row[] } & Record<
  (typeof CLUSTER_TABLES)[number],
  Row[]
>;

const RENT_WORDS: Record<RentEntryKind, string> = {
  payment: 'Payment',
  late_fee: 'Late fee',
  charge: 'Charge',
  credit: 'Credit',
};
const FOLDERS: Record<string, string> = { receipt: 'Receipts', photo: 'Photos', document: 'Documents' };
const MAX_NAME_LENGTH = 100;

const READ_ME = `This is everything you have in ypuf.

One folder per cluster:
  Properties.csv, Owners.csv, Expenses.csv    open in Excel, Numbers, or Google Sheets
  Bills.csv                                   what is due, and what was paid
  Repairs.csv, Vendors.csv                    what broke, who fixed it, and what it cost
  House book.csv                              what is in each rental, how old it is, and its warranty
  Stickers.csv                                what the sticker in each rental says
  Listings.csv                                what you wrote to rent a place out, and where it was posted
  Applications.csv                            who applied for a place, and what you answered
  Leases.csv, Rent.csv                        who lives where, and what they paid
  Schedule E summary.csv                      each year's expenses by property and tax form line
  Activity.csv                                who changed what, and when
  A folder per property                       receipts, photos, and documents

everything.json holds the complete records, for moving to another program. ypuf can also read them back in: open
Settings, then Restore a backup.

Schedule E line numbers come from the 2026 form. This is a summary for your tax preparer, not tax advice.
`;

/** What strangers wrote about their lives. Whoever may only look can't read it on the website either. */
const FOR_MANAGERS = ['applications', 'applicants'];

type Source = Pick<AccountContext, 'db' | 'now' | 'vault'>;

/** Proves later that a printed code was this person's, so that their stickers and signs work again after a restore. */
const sealed = (
  rows: Row[] = [],
  column: 'token' | 'code',
  { vault }: Source,
  email: string,
): Promise<Row[]> =>
  Promise.all(rows.map(async (row) => ({ ...row, seal: await vault.seal(String(row[column]), email) })));

async function loadCluster(
  ctx: Source,
  cluster: { id: string; name: string; role: string },
  email: string,
): Promise<ClusterData> {
  const [memberships, coming, ...tables] = await ctx.db.batch<Row>([
    ctx.db
      .prepare(
        `SELECT m.user_id, u.name, u.email, m.role, m.created_at
         FROM memberships m JOIN "user" u ON u.id = m.user_id WHERE m.cluster_id = ? ORDER BY m.rowid`,
      )
      .bind(cluster.id),
    ctx.db.prepare('SELECT * FROM files_to_come WHERE cluster_id = ? ORDER BY rowid').bind(cluster.id),
    ...CLUSTER_TABLES.map((table) =>
      ctx.db.prepare(`SELECT * FROM ${table} WHERE cluster_id = ? ORDER BY rowid`).bind(cluster.id),
    ),
  ]);
  const isManager = roleAllows(cluster.role as Role, 'manager');
  const isHidden = (table: string) => FOR_MANAGERS.includes(table) && !isManager;
  const rows = Object.fromEntries(
    CLUSTER_TABLES.map((table, i) => [table, isHidden(table) ? [] : (tables[i]?.results ?? [])]),
  );
  return {
    ...cluster,
    memberships: memberships?.results ?? [],
    ...rows,
    // An AI that asks to say no says why, and what a report said.
    approvals: (rows.approvals ?? []).filter(
      ({ operation }) => isManager || operation !== 'answer_application',
    ),
    stickers: await sealed(rows.stickers, 'token', ctx, email),
    yard_signs: await sealed(rows.yard_signs, 'code', ctx, email),
    coming: coming?.results ?? [],
  } as ClusterData;
}

export function safeName(name: string): string {
  const cleaned = name
    .replace(/[\\/:*?"<>|\p{Cc}]/gu, '-')
    .replace(/^[.\s]+|[.\s]+$/g, '')
    .slice(0, MAX_NAME_LENGTH)
    .toWellFormed();
  return cleaned || 'Untitled';
}

/** Adds "(2)" and so on, ignoring case because many computers do. */
export function uniqueNames(used: Iterable<string> = []): (path: string, extension?: string) => string {
  const taken = new Set([...used].map((path) => path.toLowerCase()));
  return (path, extension = '') => {
    let candidate = `${path}${extension}`;
    for (let n = 2; taken.has(candidate.toLowerCase()); n++) candidate = `${path} (${n})${extension}`;
    taken.add(candidate.toLowerCase());
    return candidate;
  };
}

const label = (property: Row) => `${property.street}, ${property.city}`;
const dollars = (cents: Row[string] | undefined) => (typeof cents === 'number' ? fromCents(cents) : null);
const tenantsIn = (lease: Row): Tenant[] => JSON.parse(String(lease.tenants_json));
const category = (row: Row) => CATEGORIES[row.category as CategoryId];
/** The parts of one payment share an id. Any other expense is a payment of its own. */
const paymentOf = (expense: Row) => expense.payment_id ?? expense.id ?? null;
const totalOf = (expenses: Row[]) =>
  expenses.reduce((sum, { amount_cents }) => sum + Number(amount_cents), 0);

/** Where files go, and where the ones that were sent before already are. */
export interface FilePlaces {
  /** The folder in the owner's bucket that has the files. Null when they come along in the ZIP. */
  folder: string | null;
  prefix: string;
  known: ReadonlyMap<string, string>;
}

const IN_THIS_EXPORT: FilePlaces = { folder: null, prefix: '', known: new Map() };

export interface ExportedFile {
  id: string;
  path: string;
  contentType: ContentType;
  addedAt: string;
}

class ClusterExport {
  readonly folder: string;
  readonly #data: ClusterData;
  readonly #properties: Map<Row[string], Row>;
  readonly #expenses: Map<Row[string], Row>;
  readonly #payments: Map<Row[string], Row[]>;
  readonly #paths: Map<Row[string], string>;

  constructor(data: ClusterData, folder: string, places: FilePlaces) {
    this.#data = data;
    this.folder = folder;
    this.#properties = new Map(data.properties.map((row) => [row.id ?? null, row]));
    this.#expenses = new Map(data.expenses.map((row) => [row.id ?? null, row]));
    this.#payments = Map.groupBy(data.expenses, paymentOf);
    const unique = uniqueNames(places.known.values());
    this.#paths = new Map(
      data.files.map((file) => [
        file.id ?? null,
        places.known.get(String(file.id)) ?? this.#pathFor(file, places.prefix, unique),
      ]),
    );
  }

  #pathFor(file: Row, prefix: string, unique: ReturnType<typeof uniqueNames>): string {
    const expense = this.#expenses.get(file.expense_id ?? null);
    const property = this.#properties.get(file.property_id ?? expense?.property_id ?? null);
    const extension = `.${FILE_TYPES[file.content_type as keyof typeof FILE_TYPES]}`;
    const name = String(file.name);
    const base = name.toLowerCase().endsWith(extension) ? name.slice(0, -extension.length) : name;
    const roomWords = file.room ? [file.moment === 'in' ? 'Move-in' : 'Move-out', file.room] : [];
    const details = expense
      ? [expense.spent_on, expense.vendor, fromCents(totalOf(this.#partsWith(expense))), base]
      : [...roomWords, base];
    return unique(
      [
        prefix + this.folder,
        property ? safeName(label(property)) : 'Shared',
        FOLDERS[String(file.kind)],
        safeName(details.filter(Boolean).join(' ')),
      ].join('/'),
      extension,
    );
  }

  #partsWith(expense: Row): Row[] {
    return this.#payments.get(paymentOf(expense)) ?? [expense];
  }

  #propertyName(id: Row[string] | undefined): string {
    const property = this.#properties.get(id ?? null);
    return property ? label(property) : 'Not assigned';
  }

  #unitName(id: Row[string] | undefined): Row[string] | undefined {
    return this.#data.units.find((unit) => unit.id === id)?.name;
  }

  spreadsheets(): { name: string; input: string }[] {
    return [
      { name: `${this.folder}/Properties.csv`, input: this.#propertiesCsv() },
      { name: `${this.folder}/Owners.csv`, input: this.#ownersCsv() },
      { name: `${this.folder}/Expenses.csv`, input: this.#expensesCsv() },
      { name: `${this.folder}/Bills.csv`, input: this.#billsCsv() },
      { name: `${this.folder}/Repairs.csv`, input: this.#repairsCsv() },
      { name: `${this.folder}/House book.csv`, input: this.#houseBookCsv() },
      { name: `${this.folder}/Vendors.csv`, input: this.#vendorsCsv() },
      { name: `${this.folder}/Stickers.csv`, input: this.#stickersCsv() },
      { name: `${this.folder}/Listings.csv`, input: this.#listingsCsv() },
      { name: `${this.folder}/Applications.csv`, input: this.#applicationsCsv() },
      { name: `${this.folder}/Leases.csv`, input: this.#leasesCsv() },
      { name: `${this.folder}/Rent.csv`, input: this.#rentCsv() },
      { name: `${this.folder}/Schedule E summary.csv`, input: this.#scheduleECsv() },
      { name: `${this.folder}/Activity.csv`, input: this.#activityCsv() },
    ];
  }

  #ownersOf(propertyId: Row[string] | undefined): string {
    return this.#data.property_owners
      .filter((share) => share.property_id === propertyId)
      .map((share) => {
        const owner = this.#data.owners.find((row) => row.id === share.owner_id);
        return `${owner?.name} ${Number(share.share_basis_points) / 100}%`;
      })
      .join('; ');
  }

  #propertiesCsv(): string {
    return toCsv(
      [
        'Street',
        'City',
        'State',
        'ZIP',
        'County',
        'Kind',
        'Building',
        'Nickname',
        'Owners',
        'Units',
        'Bedrooms',
        'Bathrooms',
        'Square feet',
        'Year built',
        'Purchased on',
        'Purchase price',
        'Land % of the price',
        'Ready to rent on',
        'Notes',
      ],
      this.#data.properties.map((p) => [
        p.street,
        p.city,
        p.state,
        p.zip,
        p.county,
        p.kind,
        p.building,
        p.nickname,
        this.#ownersOf(p.id),
        this.#data.units
          .filter((unit) => unit.property_id === p.id)
          .map((unit) => unit.name)
          .join('; '),
        p.bedrooms,
        p.bathrooms,
        p.square_feet,
        p.year_built,
        p.purchased_on,
        dollars(p.purchase_price_cents),
        typeof p.land_share_basis_points === 'number' ? p.land_share_basis_points / 100 : null,
        p.in_service_on,
        p.notes,
      ]),
    );
  }

  #ownersCsv(): string {
    return toCsv(
      ['Name', 'Kind'],
      this.#data.owners.map((owner) => [owner.name, owner.kind]),
    );
  }

  #expensesCsv(): string {
    const attached = Map.groupBy(this.#data.files, (file) => {
      const expense = this.#expenses.get(file.expense_id ?? null);
      return expense ? paymentOf(expense) : null;
    });
    const names = new Map(this.#data.expense_names.map((row) => [row.id ?? null, row.name]));
    const byDate = this.#data.expenses.toSorted((a, b) =>
      String(a.spent_on).localeCompare(String(b.spent_on)),
    );
    return toCsv(
      [
        'Date',
        'Property',
        'Vendor',
        'Amount',
        'Your name for it',
        'Category',
        'Schedule E line (2026 form)',
        'Description',
        'Part of a payment of',
        'Files',
      ],
      byDate.map((expense) => [
        expense.spent_on,
        this.#propertyName(expense.property_id),
        expense.vendor,
        dollars(expense.amount_cents),
        names.get(expense.name_id ?? null),
        category(expense).label,
        category(expense).scheduleELine,
        expense.description,
        expense.payment_id ? fromCents(totalOf(this.#partsWith(expense))) : null,
        (attached.get(paymentOf(expense)) ?? []).map((file) => this.pathOf(file)).join('; '),
      ]),
    );
  }

  #billsCsv(): string {
    const byDueDate = this.#data.bills.toSorted((a, b) => String(a.due_on).localeCompare(String(b.due_on)));
    return toCsv(
      [
        'Due',
        'Property',
        'Bill',
        'Amount',
        'Category',
        'Paid on',
        'Comes again',
        'Pays itself',
        'Still owed',
      ],
      byDueDate.map((bill) => [
        bill.due_on,
        this.#propertyName(bill.property_id),
        bill.title,
        dollars(bill.amount_cents),
        category(bill).label,
        this.#expenses.get(bill.expense_id ?? null)?.spent_on ?? null,
        bill.every_months ? repeatWords(bill.every_months as EveryMonths) : null,
        bill.pays_itself ? 'yes' : null,
        dollars(bill.loan_balance_cents),
      ]),
    );
  }

  #repairsCsv(): string {
    const vendors = new Map(this.#data.vendors.map((vendor) => [vendor.id ?? null, vendor.name]));
    return toCsv(
      [
        'Reported',
        'Property',
        'Unit',
        'What',
        'Details',
        'Kind of work',
        'How urgent',
        'Reported by',
        'Their contact',
        'Vendor',
        'Scheduled',
        'Quote',
        'Done',
        'Cost',
      ],
      this.#data.repairs.map((repair) => [
        String(repair.created_at).slice(0, 10),
        this.#propertyName(repair.property_id),
        this.#unitName(repair.unit_id),
        repair.title,
        repair.details,
        repair.job === null ? null : JOBS[repair.job as JobId].label,
        repair.urgency,
        repair.reported_by,
        repair.reported_contact,
        vendors.get(repair.vendor_id ?? null),
        repair.scheduled_on,
        dollars(repair.quote_cents),
        repair.done_on,
        dollars(this.#expenses.get(repair.expense_id ?? null)?.amount_cents),
      ]),
    );
  }

  #houseBookCsv(): string {
    return toCsv(
      [
        'Property',
        'Unit',
        'What',
        'Name',
        'Brand',
        'Model',
        'Serial number',
        'Made',
        'Put in on',
        'Warranty until',
        'Notes',
      ],
      this.#data.equipment.map((one) => [
        this.#propertyName(one.property_id),
        this.#unitName(one.unit_id),
        EQUIPMENT_KINDS[one.kind as EquipmentKind].label,
        one.name,
        one.brand,
        one.model,
        one.serial,
        one.made_on,
        one.installed_on,
        one.warranty_until,
        one.notes,
      ]),
    );
  }

  #vendorsCsv(): string {
    return toCsv(
      ['Name', 'Trade', 'Phone', 'Email', 'Notes'],
      this.#data.vendors.map((vendor) => [
        vendor.name,
        vendor.trade,
        vendor.phone,
        vendor.email,
        vendor.notes,
      ]),
    );
  }

  #stickersCsv(): string {
    return toCsv(
      [
        'Property',
        'Unit',
        'Water shutoff',
        'Breaker box',
        'Gas shutoff',
        'Emergency phone',
        'Notes',
        'Trash day',
        'Trash notes',
        'Wi-Fi',
        'Wi-Fi password',
        'Parking',
        'How to pay rent',
      ],
      this.#data.stickers.map((sticker) => [
        this.#propertyName(sticker.property_id),
        this.#unitName(sticker.unit_id),
        sticker.water_shutoff,
        sticker.breaker,
        sticker.gas_shutoff,
        sticker.emergency_phone,
        sticker.emergency_notes,
        sticker.trash_day,
        sticker.trash_notes,
        sticker.wifi_name,
        sticker.wifi_password,
        sticker.parking,
        sticker.how_to_pay,
      ]),
    );
  }

  #applicationsCsv(): string {
    const { listings, applications, applicants } = this.#data;
    const answers: Record<string, string> = {
      waiting: 'Not answered',
      yes: 'Yes',
      no: 'No',
      taken_back: 'Taken back',
    };
    return toCsv(
      [
        'Property',
        'Unit',
        'Applied together',
        'Name',
        'Email',
        'Phone',
        'Signed on',
        'All of them done',
        'Answer',
        'Answered on',
        'Why',
      ],
      applications.flatMap((application) => {
        const listing = listings.find(({ id }) => id === application.listing_id);
        const people = applicants
          .filter((one) => one.application_id === application.id)
          .toSorted((a, b) => Number(a.position) - Number(b.position));
        const answer = application.answer_json === null ? null : JSON.parse(String(application.answer_json));
        return people.map((one) => [
          this.#propertyName(listing?.property_id),
          this.#unitName(listing?.unit_id),
          people.map(({ name }) => name).join('; '),
          one.name,
          one.email,
          one.phone,
          one.signed_at,
          application.finished_at,
          answers[String(application.status)],
          application.answered_at,
          answer?.because,
        ]);
      }),
    );
  }

  #listingsCsv(): string {
    const files = new Map(this.#data.files.map((file) => [file.id, file]));
    const photosOf = (listing: Row) =>
      this.#data.listing_photos
        .filter((photo) => photo.listing_id === listing.id)
        .toSorted((a, b) => Number(a.position) - Number(b.position))
        .map((photo) => this.pathOf(files.get(photo.file_id ?? null) ?? {}))
        .join('; ');
    const postsOf = (listing: Row) =>
      this.#data.listing_posts
        .filter((post) => post.listing_id === listing.id)
        .map(({ site, url, posted_on, taken_down_on }) =>
          [site, url, `posted ${posted_on}`, taken_down_on && `taken down ${taken_down_on}`]
            .filter(Boolean)
            .join(', '),
        )
        .join('; ');
    return toCsv(
      [
        'Property',
        'Unit',
        'Status',
        'Headline',
        'Description',
        'Rent',
        'Deposit',
        'Available on',
        'Lease months',
        'Pets',
        'Parking',
        'Laundry',
        'Utilities included',
        'Other facts',
        'Contact',
        'Photos',
        'Posts',
      ],
      this.#data.listings.map((listing) => [
        this.#propertyName(listing.property_id),
        this.#unitName(listing.unit_id),
        listing.status,
        listing.headline,
        listing.description,
        dollars(listing.rent_cents),
        dollars(listing.deposit_cents),
        listing.available_on,
        listing.lease_months,
        listing.pets,
        listing.parking,
        listing.laundry,
        listing.utilities_included,
        listing.other_facts,
        listing.contact,
        photosOf(listing),
        postsOf(listing),
      ]),
    );
  }

  #leasesCsv(): string {
    return toCsv(
      [
        'Property',
        'Unit',
        'Tenants',
        'Email',
        'Phone',
        'Starts',
        'Ends',
        'Rent',
        'Due day',
        'Deposit',
        'Moved out',
        'Deposit settled',
        'Kept from deposit',
        'Notes',
      ],
      this.#data.leases.map((lease) => {
        const tenants = tenantsIn(lease);
        const deductions: { what: string; cents: number }[] = JSON.parse(String(lease.deductions_json));
        return [
          this.#propertyName(lease.property_id),
          this.#unitName(lease.unit_id),
          tenants.map(({ name }) => name).join('; '),
          tenants.flatMap(({ email }) => email ?? []).join('; '),
          tenants.flatMap(({ phone }) => phone ?? []).join('; '),
          lease.starts_on,
          lease.ends_on ?? 'Month to month',
          dollars(lease.rent_cents),
          lease.due_day,
          dollars(lease.deposit_cents),
          lease.moved_out_on,
          lease.deposit_settled_on,
          deductions.map(({ what, cents }) => `${what} ${fromCents(cents)}`).join('; '),
          lease.notes,
        ];
      }),
    );
  }

  #rentCsv(): string {
    const leases = new Map(this.#data.leases.map((lease) => [lease.id ?? null, lease]));
    const byDate = this.#data.rent_entries.toSorted((a, b) =>
      String(a.happened_on).localeCompare(String(b.happened_on)),
    );
    return toCsv(
      ['Date', 'Property', 'Tenants', 'Kind', 'Amount', 'Note'],
      byDate.map((entry) => {
        const lease = leases.get(entry.lease_id ?? null);
        return [
          entry.happened_on,
          this.#propertyName(lease?.property_id),
          lease
            ? tenantsIn(lease)
                .map(({ name }) => name)
                .join('; ')
            : null,
          RENT_WORDS[entry.kind as RentEntryKind],
          dollars(entry.amount_cents),
          entry.note,
        ];
      }),
    );
  }

  #scheduleECsv(): string {
    const groups = Map.groupBy(this.#data.expenses, (expense) =>
      JSON.stringify([
        String(expense.spent_on).slice(0, 4),
        this.#propertyName(expense.property_id),
        CATEGORY_IDS.indexOf(expense.category as CategoryId),
        expense.property_id,
      ]),
    );
    const rows = [...groups].map(([key, expenses]) => {
      const [year, property, order] = JSON.parse(key) as [string, string, number];
      const { scheduleELine, label: name } = CATEGORIES[CATEGORY_IDS[order] as CategoryId];
      const total = fromCents(totalOf(expenses));
      return { year, property, order, cells: [year, property, scheduleELine, name, total] };
    });
    rows.sort(
      (a, b) => a.year.localeCompare(b.year) || a.property.localeCompare(b.property) || a.order - b.order,
    );
    return toCsv(
      ['Year', 'Property', 'Line', 'Category', 'Total'],
      rows.map((row) => row.cells),
    );
  }

  #activityCsv(): string {
    const people = new Map(this.#data.memberships.map((m) => [m.user_id ?? null, m.name || m.email]));
    return toCsv(
      ['When', 'Person', 'Agent', 'What'],
      this.#data.activity_log.map((entry) => [
        entry.created_at,
        people.get(entry.user_id ?? null) ?? 'Former member',
        entry.agent_name,
        entry.summary,
      ]),
    );
  }

  pathOf(file: Row): string {
    return this.#paths.get(file.id ?? null) ?? '';
  }

  /**
   * The complete records, with where each file is. One that an earlier restore still waits for is in that backup. What
   * automatic reading made of a receipt stays behind, because the receipt itself says it better.
   */
  records() {
    const { coming, ...data } = this.#data;
    const files = data.files.map(({ read_json: _, ...file }) => ({ ...file, path: this.pathOf(file) }));
    const comingFiles = coming.map(
      ({
        listings_json: _,
        equipment_json: __,
        stickers_json: ___,
        signing_id: ____,
        own_paper_id: _____,
        ...file
      }) => file,
    );
    /** Which photo is still to come for each record that shows one. */
    const photoFor = (column: 'equipment_json' | 'stickers_json') =>
      new Map(
        coming.flatMap(({ id, [column]: shownBy }) =>
          (JSON.parse(String(shownBy)) as string[]).map((record) => [record, id] as const),
        ),
      );
    const [labels, valves] = [photoFor('equipment_json'), photoFor('stickers_json')];
    /** Which file is still to come for each row, by the column that says so. */
    const fileFor = (column: 'signing_id' | 'own_paper_id') =>
      new Map(coming.flatMap(({ id, [column]: row }) => (row ? [[String(row), id] as const] : [])));
    const [signed, own] = [fileFor('signing_id'), fileFor('own_paper_id')];
    const comingPhotos = coming.flatMap(({ id, cluster_id, listings_json }) =>
      (JSON.parse(String(listings_json)) as Row[]).map((listing) => ({
        ...listing,
        file_id: id,
        cluster_id,
      })),
    );
    return {
      ...data,
      files: [...files, ...comingFiles],
      listing_photos: [...data.listing_photos, ...comingPhotos],
      equipment: data.equipment.map((one) => ({
        ...one,
        photo_id: one.photo_id ?? labels.get(String(one.id)) ?? null,
      })),
      stickers: data.stickers.map((one) => ({
        ...one,
        water_photo_id: one.water_photo_id ?? valves.get(String(one.id)) ?? null,
      })),
      signings: data.signings.map((one) => ({
        ...one,
        file_id: one.file_id ?? signed.get(String(one.id)) ?? null,
      })),
      own_papers: data.own_papers.map((one) => ({
        ...one,
        file_id: one.file_id ?? own.get(String(one.id)) ?? null,
      })),
    };
  }

  files(): ExportedFile[] {
    return this.#data.files.map((file) => ({
      id: String(file.id),
      path: this.pathOf(file),
      contentType: file.content_type as ContentType,
      addedAt: String(file.created_at),
    }));
  }
}

export interface Export {
  files: ExportedFile[];
  /** Everything but the files: one complete data file, and the spreadsheets. */
  records: { name: string; input: string; lastModified: Date }[];
}

export async function gatherExport(
  ctx: Source,
  userId: string,
  places: FilePlaces = IN_THIS_EXPORT,
): Promise<Export> {
  const [accounts, clusters] = await ctx.db.batch<Row>([
    ctx.db
      .prepare(
        `SELECT u.id, u.name, u.email, l.property_limit, s.created_at AS shares_prices_since, a.language,
                r.is_on AS receipt_reading FROM "user" u
         LEFT JOIN account_limits l ON l.user_id = u.id LEFT JOIN price_sharers s ON s.user_id = u.id
         LEFT JOIN account_languages a ON a.user_id = u.id LEFT JOIN receipt_reading r ON r.user_id = u.id
         WHERE u.id = ?`,
      )
      .bind(userId),
    ctx.db
      .prepare(
        `SELECT c.id, c.name, c.created_at, m.role FROM memberships m JOIN clusters c ON c.id = m.cluster_id
         WHERE m.user_id = ? ORDER BY c.created_at, c.rowid`,
      )
      .bind(userId),
  ]);

  const [account] = accounts?.results ?? [];
  if (!account) throw new Error(`There is no account ${userId} to export`);

  const uniqueFolder = uniqueNames();
  const exports: ClusterExport[] = [];
  for (const cluster of (clusters?.results ?? []) as { id: string; name: string; role: string }[]) {
    const data = await loadCluster(ctx, cluster, String(account.email));
    exports.push(new ClusterExport(data, uniqueFolder(safeName(cluster.name)), places));
  }
  const everything = {
    format: 'ypuf-export',
    version: 1,
    exportedAt: ctx.now.toISOString(),
    folder: places.folder,
    account,
    clusters: exports.map((one) => one.records()),
  };
  const records = [
    { name: 'everything.json', input: JSON.stringify(everything, null, 2) },
    ...exports.flatMap((one) => one.spreadsheets()),
  ];
  return {
    files: exports.flatMap((one) => one.files()),
    records: records.map((record) => ({ ...record, lastModified: ctx.now })),
  };
}

/** The stored bytes, or a note in their place, so that one lost file never stops an export. */
export async function openStored(
  storage: R2Bucket,
  file: ExportedFile,
): Promise<{ path: string; stored: R2ObjectBody } | { path: string; note: string }> {
  const stored = await storage.get(file.id);
  if (stored) return { path: file.path, stored };
  console.error(`File ${file.id} is in the database but not in storage`);
  return { path: `${file.path} - MISSING.txt`, note: 'This file could not be found in storage.\n' };
}

export async function exportEverything(ctx: AccountContext): Promise<Response> {
  const { files, records } = await gatherExport(ctx, ctx.actor.userId);

  async function* contents() {
    yield { name: 'READ ME.txt', input: READ_ME, lastModified: ctx.now };
    yield* records;
    for (const file of files) {
      const opened = await openStored(ctx.files, file);
      yield 'note' in opened
        ? { name: opened.path, input: opened.note, lastModified: ctx.now }
        : {
            name: opened.path,
            input: opened.stored.body,
            size: opened.stored.size,
            lastModified: file.addedAt,
          };
    }
  }

  const archive = downloadZip(contents());
  return new Response(archive.body, {
    headers: {
      'content-type': 'application/zip',
      'content-disposition': `attachment; filename="ypuf-export-${ctx.now.toISOString().slice(0, 10)}.zip"`,
    },
  });
}
