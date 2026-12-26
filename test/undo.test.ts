import { env } from 'cloudflare:workers';
import { beforeAll, describe, expect, it } from 'vitest';
import { forgetOldNotes } from '../src/server/operations/ai-changes.ts';
import { operations } from '../src/server/operations/index.ts';
import { keyColumns, NOTED_TABLES, UNIQUE } from '../src/server/undo.ts';
import type { AiChange } from '../src/shared/ai-changes.ts';
import { buildFixture, CLUSTER_RULES } from './every-operation.ts';
import { JPEG } from './samples.ts';
import {
  asAgent,
  asPerson,
  createUser,
  errorCode,
  errorMessage,
  NOW,
  propertyInput,
  sendFile,
} from './support.ts';
import { seedCounty } from './taxes/homes.ts';

const DAY = 24 * 60 * 60 * 1000;

async function recordsIn(clusterId: string) {
  const tables = await env.DB.batch(
    NOTED_TABLES.map((table) =>
      env.DB.prepare(`SELECT * FROM ${table} WHERE cluster_id = ?`).bind(clusterId),
    ),
  );
  return Object.fromEntries(
    NOTED_TABLES.map((table, i) => [table, tables[i]?.results.map((row) => JSON.stringify(row)).sort()]),
  );
}

async function setUp() {
  const sam = await createUser();
  const { clusterId } = sam;
  const [call, claude] = [asPerson(sam), asAgent(sam)];
  const { id: propertyId } = await call('create_property', propertyInput(clusterId));
  const changes = (): Promise<AiChange[]> => call('list_ai_changes', { clusterId });
  const undo = async (howMany = 1) =>
    call('undo_changes', { clusterId, changeIds: (await changes()).slice(0, howMany).map(({ id }) => id) });
  const spend = (fields: Record<string, unknown> = {}, as = claude) =>
    as('create_expense', {
      clusterId,
      propertyId,
      spentOn: '2026-06-15',
      amount: '45.10',
      category: 'repairs',
      vendor: 'Home Depot',
      ...fields,
    });
  const expenses = async () => (await call('list_expenses', { clusterId })).expenses;
  return { sam, clusterId, propertyId, call, claude, changes, undo, spend, expenses };
}

describe('what the database notes', () => {
  it.each(NOTED_TABLES)('has every column of %s', async (table) => {
    const { results: columns } = await env.DB.prepare(`PRAGMA table_info(${table})`).all<{
      name: string;
      pk: number;
    }>();
    const { results: triggers } = await env.DB.prepare(
      "SELECT sql FROM sqlite_master WHERE type = 'trigger' AND tbl_name = ? AND name LIKE '%_noted'",
    )
      .bind(table)
      .all<{ sql: string }>();
    const rows = triggers.flatMap(({ sql }) =>
      [...sql.matchAll(/(OLD|NEW)\.(\w+)/g)].map(([, , name]) => name),
    );
    const names = columns.map(({ name }) => name);
    // Once for a row that is added, twice for one that changes, and once for one that goes.
    expect(rows.toSorted()).toEqual([...names, ...names, ...names, ...names].toSorted());
    const keys = columns.filter(({ pk }) => pk > 0).toSorted((a, b) => a.pk - b.pk);
    expect(keyColumns(table)).toEqual(keys.map(({ name }) => name));
  });

  it('has every name that only one row can have', async () => {
    const found = await Promise.all(
      NOTED_TABLES.map(async (table) => {
        const { results: indexes } = await env.DB.prepare(`PRAGMA index_list(${table})`).all<{
          name: string;
          unique: number;
          origin: string;
        }>();
        const unique = indexes.filter((index) => index.unique === 1 && index.origin !== 'pk');
        const columns = await Promise.all(
          unique.map(async ({ name }) => {
            const { results } = await env.DB.prepare(`PRAGMA index_info(${name})`).all<{
              name: string | null;
            }>();
            return results.map((column) => column.name);
          }),
        );
        // An id is unique by itself. One sticker for each place is checked by the property and unit it belongs to.
        const others = columns.filter((names) => !names.includes('id') && !names.includes(null));
        return [table, others.map((names) => names.join()).sort()];
      }),
    );
    const known = NOTED_TABLES.map((table) => [
      table,
      (UNIQUE[table] ?? []).map((names) => names.join()).sort(),
    ]);
    expect(found).toEqual(known);
  });

  it('is only what agents do', async () => {
    const { spend, call } = await setUp();
    await spend({}, call);
    const { results } = await env.DB.prepare('SELECT * FROM row_changes').all();
    expect(results).toEqual([]);
  });

  it('leaves nothing behind when a change is refused', async () => {
    const { claude, clusterId } = await setUp();
    await errorCode(claude('update_expense', { expenseId: crypto.randomUUID(), amount: '1.00' }));
    const { results } = await env.DB.prepare('SELECT * FROM noting').all();
    expect([results, clusterId.length]).toEqual([[], 36]);
  });
});

/**
 * A message that went out stays out, a file that is sent has a test of its own, drafts only count once a person takes
 * them, and a cluster's name isn't a record in it.
 */
const NOTHING_TO_UNDO = ['mark_message_sent', 'create_upload', 'draft_records', 'rename_cluster'];

/** What an agent may do in a cluster without asking. */
const FREELY = Object.entries(CLUSTER_RULES).filter(
  ([name]) => operations.get(name)?.access === 'write' && !NOTHING_TO_UNDO.includes(name),
);

describe('taking back', () => {
  beforeAll(() => seedCounty());

  it.each(FREELY)('%s leaves everything as it was', async (name, { input }) => {
    // #given
    const admin = await createUser('Admin');
    const fixture = await buildFixture({ user: admin, role: 'admin' });
    const { clusterId } = fixture;
    const before = await recordsIn(clusterId);
    await asAgent(admin)(name, input(fixture));
    const [newest] = await asPerson(admin)('list_ai_changes', { clusterId });
    expect([newest.id === fixture.aiChangeId, newest.undo]).toEqual([false, 'possible']);
    // #when
    await asPerson(admin)('undo_changes', { clusterId, changeIds: [newest.id] });
    // #then
    expect(await recordsIn(clusterId)).toEqual(before);
  });
});

describe('undo', () => {
  it('takes back an old change and a new one to the same row, with the column that came in between', async () => {
    // #given
    const { claude, call, propertyId, undo } = await setUp();
    const start = { propertyId, rent: '1.00', availableOn: '2027-02-14', isGuess: true };
    const { id: listingId } = await call('create_listing', start);
    const before = await call('get_listing', { listingId });
    await claude('update_listing', { listingId, rent: '900.00' });
    await env.DB.prepare(
      `UPDATE row_changes SET old_json = json_remove(old_json, '$.is_guess'),
         new_json = json_remove(new_json, '$.is_guess')`,
    ).run();
    await claude('update_listing', { listingId, availableOn: '2027-03-01' });
    // #when
    await undo(2);
    // #then
    const { rent, availableOn, isGuess } = await call('get_listing', { listingId });
    expect([rent, availableOn, isGuess]).toEqual([before.rent, before.availableOn, true]);
  });

  it('takes back changes from before and after a table got a new column', async () => {
    // #given
    const { claude, call, propertyId, clusterId, undo } = await setUp();
    const ads = [];
    for (const rent of ['1.00', '2.00']) ads.push(await call('create_listing', { propertyId, rent }));
    const before = await recordsIn(clusterId);
    await claude('update_listing', { listingId: ads[0].id, rent: '900.00' });
    await env.DB.prepare(
      `UPDATE row_changes SET old_json = json_remove(old_json, '$.is_guess', '$.is_open', '$.round'),
         new_json = json_remove(new_json, '$.is_guess', '$.is_open', '$.round')`,
    ).run();
    await claude('update_listing', { listingId: ads[1].id, rent: '900.00' });
    // #when
    await undo(2);
    // #then
    const rents = (records: Awaited<ReturnType<typeof recordsIn>>) =>
      records.listings?.map((row) => JSON.parse(row).rent_cents);
    expect(rents(await recordsIn(clusterId))).toEqual(rents(before));
  });

  it('opens a repair again, without the expense that finished it', async () => {
    // #given
    const { claude, call, propertyId, clusterId, undo } = await setUp();
    const { id: repairId } = await call('create_repair', { propertyId, title: 'Leak' });
    const before = await recordsIn(clusterId);
    await claude('finish_repair', { repairId, doneOn: '2026-12-20', cost: '185.00' });
    // #when
    await undo();
    // #then
    expect(await recordsIn(clusterId)).toEqual(before);
  });

  it('puts back what an edit replaced', async () => {
    const { claude, spend, call, undo, expenses } = await setUp();
    const { id: expenseId } = await spend({}, call);
    await claude('update_expense', { expenseId, amount: '999.00', vendor: 'Wrong Store' });
    await undo();
    expect(await expenses()).toMatchObject([{ amount: '45.10', vendor: 'Home Depot' }]);
  });

  it('opens a bill again, without the one after it', async () => {
    // #given
    const { claude, call, propertyId, clusterId, undo, expenses } = await setUp();
    const { id: billId } = await call('create_bill', {
      propertyId,
      title: 'Lawn',
      category: 'cleaning_maintenance',
      dueOn: '2026-12-12',
      amount: '95.00',
      everyMonths: 1,
    });
    await claude('pay_bill', { billId, paidOn: '2026-12-12' });
    // #when
    await undo();
    // #then
    const bills = await call('list_bills', { clusterId });
    expect([bills.length, bills[0].expenseId, await expenses()]).toEqual([1, null, []]);
  });

  it('removes the bytes of a file that the agent sent', async () => {
    // #given
    const { claude, clusterId, call, undo } = await setUp();
    const { uploadUrl } = await claude('create_upload', { clusterId, kind: 'receipt', name: 'r.jpg' });
    const { id } = await sendFile(uploadUrl, JPEG);
    // #when
    await undo();
    // #then
    expect([await call('list_files', { clusterId }), await env.FILES.head(id)]).toEqual([[], null]);
  });

  it('takes back a whole visit, with everything that hangs together', async () => {
    // #given
    const { sam, claude, clusterId, undo } = await setUp();
    const before = await recordsIn(clusterId);
    const next = await claude('create_property', propertyInput(clusterId, { street: '9 New St' }));
    const { id: vendorId } = await claude('create_vendor', { clusterId, name: 'Joe' });
    const repair = await claude('create_repair', { propertyId: next.id, title: 'Leak', vendorId });
    await claude('update_repair', { repairId: repair.id, title: 'Bigger leak' });
    // #when
    const result = await undo(4);
    // #then
    expect([result, await recordsIn(clusterId)]).toEqual([{ undone: 4, kept: [] }, before]);
    expect(sam.clusterId).toBe(clusterId);
  });

  it('writes down who took it back', async () => {
    const { spend, undo, call, clusterId } = await setUp();
    await spend();
    await undo();
    const [entry] = await call('list_activity', { clusterId });
    expect(entry).toMatchObject({
      agent: null,
      person: 'Sam',
      summary: 'Undo “Add expense $45.10, Home Depot, Repairs”',
    });
  });

  it('says how many, when it was more than one', async () => {
    const { spend, undo, call, clusterId } = await setUp();
    await spend();
    await spend();
    await undo(2);
    const [entry] = await call('list_activity', { clusterId });
    expect(entry.summary).toBe('Undo 2 changes by Claude');
  });
});

describe('what a person did since', () => {
  it('stays when they changed the same thing', async () => {
    // #given
    const { spend, call, undo, expenses } = await setUp();
    const { id: expenseId } = await spend();
    await call('update_expense', { expenseId, amount: '46.00' });
    // #then
    expect(await errorMessage(undo())).toBe('Somebody changed it since, so it stays the way it is now.');
    expect(await expenses()).toHaveLength(1);
  });

  it('stays when they added a receipt to what the agent made', async () => {
    // #given
    const { spend, call, clusterId, undo, expenses } = await setUp();
    const { id: expenseId } = await spend();
    const { uploadUrl } = await call('create_upload', {
      clusterId,
      kind: 'receipt',
      name: 'r.jpg',
      expenseId,
    });
    const { id } = await sendFile(uploadUrl, JPEG);
    // #then
    expect(await errorMessage(undo())).toBe('Something else hangs on it by now, so it stays.');
    expect([(await expenses()).length, (await env.FILES.head(id)) !== null]).toEqual([1, true]);
  });

  it('stays along with what it needs, while the rest goes', async () => {
    // #given
    const { claude, call, spend, clusterId, undo, expenses } = await setUp();
    const next = await claude('create_property', propertyInput(clusterId, { street: '9 New St' }));
    const { id: kept } = await spend({ propertyId: next.id, vendor: 'Kept' });
    await spend({ propertyId: next.id, vendor: 'Gone' });
    await call('update_expense', { expenseId: kept, amount: '46.00' });
    // #when
    const result = await undo(3);
    // #then
    expect([result.undone, result.kept.map(({ why }: { why: string }) => why)]).toEqual([
      1,
      [
        'Somebody changed it since, so it stays the way it is now.',
        'Something else hangs on it by now, so it stays.',
      ],
    ]);
    expect((await expenses()).map(({ vendor }: { vendor: string }) => vendor)).toEqual(['Kept']);
  });

  it('isn’t touched by an undo of something older', async () => {
    // #given
    const { claude, spend, call, clusterId, changes, expenses } = await setUp();
    const { id: expenseId } = await spend({}, call);
    await claude('update_expense', { expenseId, vendor: 'First' });
    await claude('update_expense', { expenseId, vendor: 'Second' });
    const [, older] = await changes();
    // #then
    const attempt = call('undo_changes', { clusterId, changeIds: [older?.id] });
    expect(await errorCode(attempt)).toBe('conflict');
    expect(await expenses()).toMatchObject([{ vendor: 'Second' }]);
  });
});

describe('names that only one thing can have', () => {
  it('go back where they were after a swap', async () => {
    // #given
    const { claude, call, clusterId, propertyId, undo } = await setUp();
    const { units } = await call('set_units', { propertyId, units: [{ name: 'A' }, { name: 'B' }] });
    const before = await recordsIn(clusterId);
    const [a, b] = units;
    await claude('set_units', {
      propertyId,
      units: [
        { unitId: a.id, name: 'B' },
        { unitId: b.id, name: 'A' },
      ],
    });
    // #when
    await undo();
    // #then
    expect(await recordsIn(clusterId)).toEqual(before);
  });

  it('stay when somebody else has the old one by now', async () => {
    // #given
    const { claude, call, clusterId, undo } = await setUp();
    const lawn = { clusterId, name: 'Lawn', category: 'cleaning_maintenance' };
    const { id: nameId } = await call('create_expense_name', lawn);
    await claude('update_expense_name', { nameId, name: 'Yard' });
    await call('create_expense_name', lawn);
    // #then
    expect(await errorMessage(undo())).toBe('Something else has its place by now, so it stays.');
  });
});

/** Runs `meanwhile` between what an undo reads and what it writes. */
function interruptedBy(meanwhile: () => Promise<unknown>): D1Database {
  let hasRun = false;
  return new Proxy(env.DB, {
    get(target, name) {
      const value = Reflect.get(target, name);
      if (name !== 'batch') return typeof value === 'function' ? value.bind(target) : value;
      return async (statements: D1PreparedStatement[]) => {
        const results = await env.DB.batch(statements);
        if (!hasRun && statements.length > NOTED_TABLES.length) {
          hasRun = true;
          await meanwhile();
        }
        return results;
      };
    },
  });
}

describe('a change at the same moment', () => {
  it('leaves everything alone after another undo of the same thing, and what was saved since', async () => {
    // #given
    const { sam, claude, spend, call, clusterId, changes, expenses } = await setUp();
    const { id: older } = await spend({}, call);
    await claude('update_expense', { expenseId: older, amount: '50.00' });
    const { id: newer } = await spend({ vendor: 'Lowe’s' }, call);
    await claude('update_expense', { expenseId: newer, amount: '70.00' });
    const [last, first] = await changes();
    const db = interruptedBy(async () => {
      await call('undo_changes', { clusterId, changeIds: [last?.id] });
      await call('update_expense', { expenseId: older, amount: '60.00' });
    });
    // #when
    const attempt = asPerson(sam, { tools: { db } })('undo_changes', {
      clusterId,
      changeIds: [last?.id, first?.id],
    });
    // #then
    expect(await errorMessage(attempt)).toBe('Something changed just now. Try again.');
    expect((await expenses()).find(({ id }: { id: string }) => id === older).amount).toBe('60.00');
  });

  it('wins, and the undo asks to try again', async () => {
    // #given
    const { sam, claude, spend, call, clusterId, changes, expenses } = await setUp();
    const { id: expenseId } = await spend({}, call);
    await claude('update_expense', { expenseId, amount: '50.00' });
    const [newest] = await changes();
    const db = interruptedBy(() => call('update_expense', { expenseId, amount: '60.00' }));
    // #when
    const attempt = asPerson(sam, { tools: { db } })('undo_changes', {
      clusterId,
      changeIds: [newest?.id],
    });
    // #then
    expect(await errorMessage(attempt)).toBe('Something changed just now. Try again.');
    expect(await expenses()).toMatchObject([{ amount: '60.00' }]);
  });
});

describe('what can be taken back', () => {
  it('is marked, once', async () => {
    const { spend, undo, changes } = await setUp();
    await spend();
    const before = (await changes())[0]?.undo;
    await undo();
    expect([before, (await changes())[0]?.undo, await errorCode(undo())]).toEqual([
      'possible',
      'done',
      'conflict',
    ]);
  });

  it('is not something the person said yes to, such as a deletion', async () => {
    // #given
    const { spend, claude, call, changes } = await setUp();
    const { id: expenseId } = await spend({}, call);
    const { approvalId } = await claude('delete_expense', { expenseId });
    await call('decide_approval', { approvalId, approve: true });
    // #then
    expect(await changes()).toMatchObject([{ agent: 'Claude', undo: null }]);
  });

  it('is not what ypuf or the person did', async () => {
    const { spend, call, changes } = await setUp();
    await spend({}, call);
    expect(await changes()).toEqual([]);
  });

  it('is only in the person’s own clusters', async () => {
    // #given
    const { spend, changes } = await setUp();
    await spend();
    const [theirs] = await changes();
    const other = await setUp();
    // #then
    const attempt = other.call('undo_changes', { clusterId: other.clusterId, changeIds: [theirs?.id] });
    expect([await errorCode(attempt), (await changes())[0]?.undo]).toEqual(['conflict', 'possible']);
  });

  it('is forgotten after 90 days, and the log stays', async () => {
    const { spend, changes } = await setUp();
    await spend();
    await forgetOldNotes(env.DB, new Date(NOW.getTime() + 89 * DAY));
    const before = (await changes())[0]?.undo;
    await forgetOldNotes(env.DB, new Date(NOW.getTime() + 91 * DAY));
    expect([before, (await changes())[0]?.undo]).toEqual(['possible', null]);
  });
});
