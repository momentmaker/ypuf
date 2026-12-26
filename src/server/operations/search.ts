import { z } from 'zod';
import { EQUIPMENT_KIND_IDS, EQUIPMENT_KINDS } from '../../shared/equipment.ts';
import { fromCents } from '../../shared/money.ts';
import { FOUND_KINDS, type Found, type FoundKind, type SearchResult } from '../../shared/search.ts';
import { accountRead } from '../operation.ts';
import { isOnShow } from './sql.ts';

const MOST_OF_A_KIND = 10;

interface FoundRow extends Omit<Found, 'kind' | 'detail' | 'amount'> {
  detailsJson: string;
  cents: number | null;
}

/** One line of text to look through. */
const words = (...columns: string[]): string =>
  columns.map((column) => `COALESCE(${column}, '')`).join(" || ' ' || ");

const dollarsOf = (cents: string): string => `printf('%.2f', ${cents} / 100.0)`;
const tenants = (field: string): string =>
  `(SELECT group_concat(value ->> '$.${field}', ', ') FROM json_each(l.tenants_json))`;
/** So that 5125550110 finds (512) 555-0110. */
const withoutMarks = (text: string): string =>
  ['(', ')', '-', ' ', '.', '+'].reduce((column, mark) => `replace(${column}, '${mark}', '')`, text);
const NAME_OF_PLACE = 'COALESCE(p.nickname, p.street)';

/** From the code and never from input, so it may stand in the query. */
const KIND_WORDS = `CASE q.kind ${EQUIPMENT_KIND_IDS.map((kind) => `WHEN '${kind}' THEN '${EQUIPMENT_KINDS[kind].label}'`).join(' ')} END`;
const KIND_OF_EQUIPMENT = `COALESCE(q.name, ${KIND_WORDS})`;

/** Each has the columns of FoundRow, `text` to look through, and `newest` to sort by. */
const SOURCES: Record<FoundKind, string> = {
  property: `
    SELECT p.id, p.cluster_id AS clusterId, p.id AS propertyId, ${NAME_OF_PLACE} AS title,
           json_array(p.street || ', ' || p.city) AS detailsJson, NULL AS place, NULL AS "on", NULL AS cents,
           ${words('p.nickname', 'p.street', 'p.city', 'p.zip', 'p.county', 'p.notes')} AS text, p.created_at AS newest
    FROM properties p`,
  lease: `
    SELECT l.id, l.cluster_id AS clusterId, l.property_id AS propertyId, ${tenants('name')} AS title,
           json_array(u.name, ${tenants('phone')}, ${tenants('email')}) AS detailsJson, ${NAME_OF_PLACE} AS place,
           l.starts_on AS "on", NULL AS cents,
           ${words(tenants('name'), tenants('phone'), withoutMarks(tenants('phone')), tenants('email'), 'u.name', NAME_OF_PLACE, 'l.notes')} AS text,
           l.starts_on AS newest
    FROM leases l JOIN properties p ON p.id = l.property_id LEFT JOIN units u ON u.id = l.unit_id`,
  expense: `
    SELECT e.id, e.cluster_id AS clusterId, e.property_id AS propertyId,
           COALESCE(e.vendor, n.name, e.description, 'Expense') AS title,
           json_array(n.name, e.description) AS detailsJson, ${NAME_OF_PLACE} AS place, e.spent_on AS "on",
           e.amount_cents AS cents,
           ${words('e.vendor', 'n.name', 'e.description', "replace(e.category, '_', ' ')", 'e.spent_on', dollarsOf('e.amount_cents'), NAME_OF_PLACE)} AS text,
           e.spent_on || e.created_at AS newest
    FROM expenses e LEFT JOIN expense_names n ON n.id = e.name_id LEFT JOIN properties p ON p.id = e.property_id`,
  bill: `
    SELECT b.id, b.cluster_id AS clusterId, b.property_id AS propertyId, b.title, json_array(b.vendor) AS detailsJson,
           ${NAME_OF_PLACE} AS place, b.due_on AS "on", b.amount_cents AS cents,
           ${words('b.title', 'b.vendor', 'b.due_on', dollarsOf('b.amount_cents'), NAME_OF_PLACE)} AS text,
           b.created_at AS newest
    FROM bills b LEFT JOIN properties p ON p.id = b.property_id WHERE b.expense_id IS NULL`,
  repair: `
    SELECT r.id, r.cluster_id AS clusterId, r.property_id AS propertyId, r.title, json_array(r.details) AS detailsJson,
           ${NAME_OF_PLACE} AS place, substr(r.created_at, 1, 10) AS "on", NULL AS cents,
           ${words('r.title', 'r.details', 'v.name', NAME_OF_PLACE)} AS text, r.created_at AS newest
    FROM repairs r JOIN properties p ON p.id = r.property_id LEFT JOIN vendors v ON v.id = r.vendor_id`,
  equipment: `
    SELECT q.id, q.cluster_id AS clusterId, q.property_id AS propertyId, ${KIND_OF_EQUIPMENT} AS title,
           json_array(CASE WHEN q.name IS NOT NULL THEN ${KIND_WORDS} END, q.brand, q.model) AS detailsJson,
           ${NAME_OF_PLACE} AS place, NULL AS "on", NULL AS cents,
           ${words(KIND_OF_EQUIPMENT, KIND_WORDS, 'q.brand', 'q.model', 'q.serial', 'q.notes', 'u.name', NAME_OF_PLACE)} AS text,
           q.created_at AS newest
    FROM equipment q JOIN properties p ON p.id = q.property_id LEFT JOIN units u ON u.id = q.unit_id`,
  vendor: `
    SELECT v.id, v.cluster_id AS clusterId, NULL AS propertyId, v.name AS title,
           json_array(v.phone, v.email) AS detailsJson, NULL AS place, NULL AS "on", NULL AS cents,
           ${words('v.name', "replace(v.trade, '_', ' ')", 'v.phone', withoutMarks('v.phone'), 'v.email', 'v.notes')} AS text,
           v.created_at AS newest
    FROM vendors v`,
  listing: `
    SELECT s.id, s.cluster_id AS clusterId, s.property_id AS propertyId, COALESCE(s.headline, 'Listing') AS title,
           json_array() AS detailsJson, ${NAME_OF_PLACE} AS place, NULL AS "on", s.rent_cents AS cents,
           ${words('s.headline', 's.description', NAME_OF_PLACE)} AS text, s.created_at AS newest
    FROM listings s JOIN properties p ON p.id = s.property_id`,
  file: `
    SELECT f.id, f.cluster_id AS clusterId, p.id AS propertyId, f.name AS title, json_array(f.room) AS detailsJson,
           ${NAME_OF_PLACE} AS place, substr(f.created_at, 1, 10) AS "on", NULL AS cents,
           ${words('f.name', 'f.room', 'f.kind', NAME_OF_PLACE)} AS text, f.created_at AS newest
    FROM files f LEFT JOIN expenses e ON e.id = f.expense_id
      LEFT JOIN properties p ON p.id = COALESCE(f.property_id, e.property_id)
    WHERE ${isOnShow('f')}`,
};

const AMOUNT = /^\$?\d[\d,]*(\.\d{1,2})?$/;

/** The database only knows the small letters of English. Amounts are looked for the way they are kept. */
function wordsOf(query: string): string[] {
  return query
    .split(/\s+/)
    .map((word) => (AMOUNT.test(word) ? word.replace(/[$,]/g, '') : word))
    .map((word) => word.replace(/[A-Z]+/g, (letters) => letters.toLowerCase()));
}

const COUNTRY = /^1(?=\d{10}$)/;
/** The first half of one, as people type it. */
const SHORTEST_PHONE = 6;

/** What could be a phone number, however it's written. The country's 1 is often left out where it's kept. */
function phoneIn(query: string): string | null {
  if (!/^[\d\s().+-]+$/.test(query)) return null;
  const digits = query.replace(/\D/g, '').replace(COUNTRY, '');
  return digits.length >= SHORTEST_PHONE ? digits : null;
}

const LONGEST_DETAIL = 140;

/** Ready to have more after it. */
const inShort = (text: string): string =>
  text.length > LONGEST_DETAIL ? `${text.slice(0, LONGEST_DETAIL).trimEnd()}…` : text.replace(/[.\s]+$/, '');

function present(kind: FoundKind, { detailsJson, cents, ...row }: FoundRow): Found {
  const details = (JSON.parse(detailsJson) as (string | null)[]).flatMap((one) =>
    one && one !== row.title ? [inShort(one)] : [],
  );
  return {
    kind,
    ...row,
    detail: [...new Set(details)].join(', ') || null,
    amount: cents === null ? null : fromCents(cents),
  };
}

export const searchOperation = accountRead({
  name: 'search',
  description:
    'Find anything by a few words. It looks through rentals, tenants, expenses, open bills, repairs, vendors, listings, and papers, across every cluster this person is in. Every word has to be there, in any order. It takes parts of words, amounts such as "86.42", and days such as "2026-06-15".',
  input: z.strictObject({ query: z.string().trim().min(2, 'Type at least two letters.').max(100) }),
  async read({ db, actor }, { query }): Promise<SearchResult> {
    const [wanted, phone] = [JSON.stringify(wordsOf(query)), phoneIn(query)];
    const results = await db.batch<FoundRow>(
      FOUND_KINDS.map((kind) =>
        db
          .prepare(
            `SELECT id, clusterId, propertyId, title, detailsJson, place, "on", cents FROM (${SOURCES[kind]})
             WHERE clusterId IN (SELECT cluster_id FROM memberships WHERE user_id = ?1)
               AND (NOT EXISTS (SELECT 1 FROM json_each(?2) WHERE instr(lower(text), value) = 0)
                 OR instr(${withoutMarks('text')}, ?4) > 0)
             ORDER BY newest DESC LIMIT ?3`,
          )
          .bind(actor.userId, wanted, MOST_OF_A_KIND + 1, phone),
      ),
    );
    const rowsOf = (i: number) => results[i]?.results ?? [];
    return {
      found: FOUND_KINDS.flatMap((kind, i) =>
        rowsOf(i)
          .slice(0, MOST_OF_A_KIND)
          .map((row) => present(kind, row)),
      ),
      hasMore: FOUND_KINDS.filter((_, i) => rowsOf(i).length > MOST_OF_A_KIND),
    };
  },
});
