import { downloadZip } from 'client-zip';
import { CATEGORIES, CATEGORY_IDS, type CategoryId } from '../shared/categories.ts';
import { fromCents } from '../shared/money.ts';
import type { AccountContext } from './context.ts';
import { toCsv } from './csv.ts';
import { FILE_TYPES } from './files.ts';

/** Each of these has a cluster_id column and is exported whole. */
const CLUSTER_TABLES = [
  'invitations',
  'owners',
  'properties',
  'property_owners',
  'expenses',
  'bills',
  'files',
  'approvals',
  'drafts',
  'activity_log',
] as const;

export const TABLES_IN_EXPORT = ['user', 'account_limits', 'clusters', 'memberships', ...CLUSTER_TABLES];

/** Sign-in secrets, short-lived links, and cleanup work. None of it is the person's own records. */
export const NOT_EXPORTED = [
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
  'upload_links',
  'deleted_files',
];

type Row = Record<string, string | number | null>;
type ClusterData = { id: string; name: string; role: string; memberships: Row[] } & Record<
  (typeof CLUSTER_TABLES)[number],
  Row[]
>;

const FOLDERS: Record<string, string> = { receipt: 'Receipts', photo: 'Photos', document: 'Documents' };
const MAX_NAME_LENGTH = 100;

const READ_ME = `This is everything you have in ypuf.

One folder per cluster:
  Properties.csv, Owners.csv, Expenses.csv    open in Excel, Numbers, or Google Sheets
  Bills.csv                                   what is due, and what was paid
  Schedule E summary.csv                      each year's expenses by property and tax form line
  Activity.csv                                who changed what, and when
  A folder per property                       receipts, photos, and documents

everything.json holds the complete records, for moving to another program.

Schedule E line numbers come from the 2026 form. This is a summary for your tax preparer, not tax advice.
`;

async function loadCluster(
  ctx: AccountContext,
  cluster: { id: string; name: string; role: string },
): Promise<ClusterData> {
  const [memberships, ...tables] = await ctx.db.batch<Row>([
    ctx.db
      .prepare(
        `SELECT m.user_id, u.name, u.email, m.role, m.created_at
         FROM memberships m JOIN "user" u ON u.id = m.user_id WHERE m.cluster_id = ? ORDER BY m.rowid`,
      )
      .bind(cluster.id),
    ...CLUSTER_TABLES.map((table) =>
      ctx.db.prepare(`SELECT * FROM ${table} WHERE cluster_id = ? ORDER BY rowid`).bind(cluster.id),
    ),
  ]);
  const rows = Object.fromEntries(CLUSTER_TABLES.map((table, i) => [table, tables[i]?.results ?? []]));
  return { ...cluster, memberships: memberships?.results ?? [], ...rows } as ClusterData;
}

function safeName(name: string): string {
  const cleaned = name
    .replace(/[\\/:*?"<>|\p{Cc}]/gu, '-')
    .replace(/^[.\s]+|[.\s]+$/g, '')
    .slice(0, MAX_NAME_LENGTH);
  return cleaned || 'Untitled';
}

/** Adds "(2)" and so on, ignoring case because many computers do. */
function uniqueNames(): (path: string, extension?: string) => string {
  const taken = new Set<string>();
  return (path, extension = '') => {
    let candidate = `${path}${extension}`;
    for (let n = 2; taken.has(candidate.toLowerCase()); n++) candidate = `${path} (${n})${extension}`;
    taken.add(candidate.toLowerCase());
    return candidate;
  };
}

const label = (property: Row) => `${property.street}, ${property.city}`;
const dollars = (cents: Row[string] | undefined) => (typeof cents === 'number' ? fromCents(cents) : null);
const category = (row: Row) => CATEGORIES[row.category as CategoryId];

class ClusterExport {
  readonly folder: string;
  readonly #data: ClusterData;
  readonly #properties: Map<Row[string], Row>;
  readonly #expenses: Map<Row[string], Row>;
  readonly #paths: Map<Row[string], string>;

  constructor(data: ClusterData, folder: string) {
    this.#data = data;
    this.folder = folder;
    this.#properties = new Map(data.properties.map((row) => [row.id ?? null, row]));
    this.#expenses = new Map(data.expenses.map((row) => [row.id ?? null, row]));
    const unique = uniqueNames();
    this.#paths = new Map(data.files.map((file) => [file.id ?? null, this.#pathFor(file, unique)]));
  }

  #pathFor(file: Row, unique: ReturnType<typeof uniqueNames>): string {
    const expense = this.#expenses.get(file.expense_id ?? null);
    const property = this.#properties.get(file.property_id ?? expense?.property_id ?? null);
    const extension = `.${FILE_TYPES[file.content_type as keyof typeof FILE_TYPES]}`;
    const name = String(file.name);
    const base = name.toLowerCase().endsWith(extension) ? name.slice(0, -extension.length) : name;
    const details = expense
      ? [expense.spent_on, expense.vendor, dollars(expense.amount_cents), base]
      : [base];
    return unique(
      [
        this.folder,
        property ? safeName(label(property)) : 'Shared',
        FOLDERS[String(file.kind)],
        safeName(details.filter(Boolean).join(' ')),
      ].join('/'),
      extension,
    );
  }

  #propertyName(id: Row[string] | undefined): string {
    const property = this.#properties.get(id ?? null);
    return property ? label(property) : 'Not assigned';
  }

  spreadsheets(): { name: string; input: string }[] {
    return [
      { name: `${this.folder}/Properties.csv`, input: this.#propertiesCsv() },
      { name: `${this.folder}/Owners.csv`, input: this.#ownersCsv() },
      { name: `${this.folder}/Expenses.csv`, input: this.#expensesCsv() },
      { name: `${this.folder}/Bills.csv`, input: this.#billsCsv() },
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
        'Nickname',
        'Owners',
        'Bedrooms',
        'Bathrooms',
        'Square feet',
        'Year built',
        'Purchased on',
        'Purchase price',
        'Notes',
      ],
      this.#data.properties.map((p) => [
        p.street,
        p.city,
        p.state,
        p.zip,
        p.county,
        p.kind,
        p.nickname,
        this.#ownersOf(p.id),
        p.bedrooms,
        p.bathrooms,
        p.square_feet,
        p.year_built,
        p.purchased_on,
        dollars(p.purchase_price_cents),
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
    const attached = Map.groupBy(this.#data.files, (file) => file.expense_id ?? null);
    const byDate = this.#data.expenses.toSorted((a, b) =>
      String(a.spent_on).localeCompare(String(b.spent_on)),
    );
    return toCsv(
      [
        'Date',
        'Property',
        'Vendor',
        'Amount',
        'Category',
        'Schedule E line (2026 form)',
        'Description',
        'Files',
      ],
      byDate.map((expense) => [
        expense.spent_on,
        this.#propertyName(expense.property_id),
        expense.vendor,
        dollars(expense.amount_cents),
        category(expense).label,
        category(expense).scheduleELine,
        expense.description,
        (attached.get(expense.id ?? null) ?? []).map((file) => this.pathOf(file)).join('; '),
      ]),
    );
  }

  #billsCsv(): string {
    const byDueDate = this.#data.bills.toSorted((a, b) => String(a.due_on).localeCompare(String(b.due_on)));
    return toCsv(
      ['Due', 'Property', 'Bill', 'Amount', 'Category', 'Paid on'],
      byDueDate.map((bill) => [
        bill.due_on,
        this.#propertyName(bill.property_id),
        bill.title,
        dollars(bill.amount_cents),
        category(bill).label,
        this.#expenses.get(bill.expense_id ?? null)?.spent_on ?? null,
      ]),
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
      const cents = expenses.reduce((sum, expense) => sum + Number(expense.amount_cents), 0);
      return { year, property, order, cells: [year, property, scheduleELine, name, fromCents(cents)] };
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

  /** The complete records, with where each file is in this export. */
  records() {
    const files = this.#data.files.map((file) => ({ ...file, path: this.pathOf(file) }));
    return { ...this.#data, files };
  }

  async *storedFiles(bucket: R2Bucket) {
    for (const file of this.#data.files) {
      const path = this.pathOf(file);
      const object = await bucket.get(String(file.id));
      if (object) {
        yield { name: path, input: object.body, size: object.size, lastModified: String(file.created_at) };
      } else {
        console.error(`File ${file.id} is in the database but not in storage`);
        yield { name: `${path} - MISSING.txt`, input: 'This file could not be found in storage.\n' };
      }
    }
  }
}

export async function exportEverything(ctx: AccountContext): Promise<Response> {
  const { userId } = ctx.actor;
  const [accounts, clusters] = await ctx.db.batch<Row>([
    ctx.db
      .prepare(
        `SELECT u.id, u.name, u.email, l.property_limit FROM "user" u
         LEFT JOIN account_limits l ON l.user_id = u.id WHERE u.id = ?`,
      )
      .bind(userId),
    ctx.db
      .prepare(
        `SELECT c.id, c.name, c.created_at, m.role FROM memberships m JOIN clusters c ON c.id = m.cluster_id
         WHERE m.user_id = ? ORDER BY c.created_at, c.rowid`,
      )
      .bind(userId),
  ]);

  const uniqueFolder = uniqueNames();
  const exports: ClusterExport[] = [];
  for (const cluster of (clusters?.results ?? []) as { id: string; name: string; role: string }[]) {
    exports.push(new ClusterExport(await loadCluster(ctx, cluster), uniqueFolder(safeName(cluster.name))));
  }
  const everything = {
    format: 'ypuf-export',
    version: 1,
    exportedAt: ctx.now.toISOString(),
    account: accounts?.results[0],
    clusters: exports.map((one) => one.records()),
  };

  async function* contents() {
    yield { name: 'READ ME.txt', input: READ_ME, lastModified: ctx.now };
    yield { name: 'everything.json', input: JSON.stringify(everything, null, 2), lastModified: ctx.now };
    for (const one of exports) {
      for (const sheet of one.spreadsheets()) yield { ...sheet, lastModified: ctx.now };
      yield* one.storedFiles(ctx.files);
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
