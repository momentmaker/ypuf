import { describe, expect, it } from 'vitest';
import type { DraftExpense, DraftList } from '../src/shared/records.ts';
import {
  addMember,
  asAgent,
  asPerson,
  createUser,
  errorCode,
  errorMessage,
  propertyInput,
  type TestUser,
} from './support.ts';

const { clusterId: _, ...MAPLE } = propertyInput('', { name: 'Maple', street: '1204 Maple Street' });

const filter = (overrides: Record<string, unknown> = {}) => ({
  source: 'Expenses.xlsx, row 2',
  property: 'Maple',
  spentOn: '2026-08-02',
  amount: '45.10',
  category: 'supplies',
  vendor: 'Home Depot',
  ...overrides,
});

const rows = (count: number) =>
  Array.from({ length: count }, (_row, i) =>
    filter({ source: `Expenses.xlsx, row ${i + 2}`, amount: `${i + 1}.00` }),
  );

async function setUp() {
  const sam = await createUser();
  const { clusterId } = sam;
  const person = asPerson(sam);
  const draft = (input: Record<string, unknown>) => asAgent(sam)('draft_records', { clusterId, ...input });
  const list = (): Promise<DraftList> => person('list_drafts', { clusterId });
  const decide = (add: { id: string }[], drop: { id: string }[] = []) =>
    person('decide_drafts', { clusterId, add: add.map(({ id }) => id), drop: drop.map(({ id }) => id) });
  const properties = () => person('list_properties', { clusterId });
  const expenses = async () => (await person('list_expenses', { clusterId })).expenses;
  return { sam, clusterId, person, draft, list, decide, properties, expenses };
}

const all = ({ properties, expenses }: DraftList) => [...properties, ...expenses];

describe('drafting', () => {
  it('changes nothing in the books, and says where a person can check it', async () => {
    const { clusterId, draft, properties, expenses } = await setUp();
    const result = await draft({ properties: [MAPLE], expenses: rows(3) });
    expect(result).toMatchObject({
      waiting: { properties: 1, expenses: 3 },
      reviewAt: `http://localhost:8787/drafts/${clusterId}`,
    });
    expect(await properties()).toEqual([]);
    expect(await expenses()).toEqual([]);
  });

  it('lists what is waiting, with where each record came from', async () => {
    const { draft, list } = await setUp();
    await draft({ properties: [MAPLE], expenses: [filter()] });
    const { properties, expenses } = await list();
    expect(properties).toMatchObject([
      {
        name: 'Maple',
        street: '1204 Maple Street',
        kind: 'single_family',
        agent: 'Claude',
        propertyId: null,
      },
    ]);
    expect(expenses).toMatchObject([
      {
        source: 'Expenses.xlsx, row 2',
        property: 'Maple',
        spentOn: '2026-08-02',
        amount: '45.10',
        category: 'supplies',
        vendor: 'Home Depot',
        agent: 'Claude',
        propertyId: null,
        propertyDraftId: properties[0]?.id,
        duplicateOf: null,
      },
    ]);
  });

  it('adds to what earlier calls drafted', async () => {
    const { draft } = await setUp();
    await draft({ properties: [MAPLE] });
    const { waiting } = await draft({ expenses: [filter()] });
    expect(waiting).toEqual({ properties: 1, expenses: 1 });
  });

  it('replaces a draft when the same source is sent again', async () => {
    const { draft, list } = await setUp();
    await draft({ properties: [MAPLE], expenses: [filter()] });
    await draft({ expenses: [filter({ amount: '54.10' })] });
    expect((await list()).expenses.map(({ amount }) => amount)).toEqual(['54.10']);
  });

  it('accepts a property that is already in ypuf', async () => {
    const { clusterId, person, draft, list } = await setUp();
    const { id } = await person('create_property', propertyInput(clusterId));
    await draft({ expenses: [filter({ property: id })] });
    expect((await list()).expenses).toMatchObject([{ propertyId: id, propertyDraftId: null }]);
  });

  it('accepts a cost shared by every property', async () => {
    const { draft, list } = await setUp();
    await draft({ expenses: [filter({ property: null })] });
    expect((await list()).expenses).toMatchObject([
      { property: null, propertyId: null, propertyDraftId: null },
    ]);
  });

  it('names a property it does not know', async () => {
    const { draft } = await setUp();
    const attempt = draft({ properties: [MAPLE], expenses: [filter({ property: 'Mapel' })] });
    expect(await errorMessage(attempt)).toContain('"Mapel"');
  });

  it("does not know another cluster's property", async () => {
    const { draft } = await setUp();
    const ana = await createUser('Ana');
    const { id } = await asPerson(ana)('create_property', propertyInput(ana.clusterId));
    expect(await errorCode(draft({ expenses: [filter({ property: id })] }))).toBe('invalid_input');
  });

  it('refuses two records with the same source in one call', async () => {
    const { draft } = await setUp();
    const attempt = draft({ properties: [MAPLE], expenses: [filter(), filter({ amount: '1.00' })] });
    expect(await errorMessage(attempt)).toContain('"Expenses.xlsx, row 2"');
  });

  it('refuses two names for one house', async () => {
    const { draft } = await setUp();
    await draft({ properties: [MAPLE] });
    const attempt = draft({ properties: [{ ...MAPLE, name: 'The rental', street: '1204 Maple St' }] });
    expect(await errorMessage(attempt)).toContain('"Maple" and "The rental"');
  });

  it('refuses an empty call', async () => {
    const { draft } = await setUp();
    expect(await errorCode(draft({}))).toBe('invalid_input');
  });

  it('stops at 1,000 waiting records', async () => {
    const { draft } = await setUp();
    await draft({ properties: [MAPLE] });
    const batch = (from: number) =>
      rows(200).map((row, i) => ({ ...row, source: `Expenses.xlsx, row ${from + i}` }));
    for (let from = 0; from < 800; from += 200) await draft({ expenses: batch(from) });
    expect(await errorCode(draft({ expenses: batch(800) }))).toBe('limit_reached');
  });
});

describe('spotting what is already there', () => {
  it('matches a drafted property to the same address in ypuf', async () => {
    const { clusterId, person, draft, list } = await setUp();
    const { id } = await person(
      'create_property',
      propertyInput(clusterId, { street: '1204 Maple St.', zip: '78664-1234' }),
    );
    await draft({ properties: [MAPLE], expenses: [filter()] });
    const { properties, expenses } = await list();
    expect(properties[0]?.propertyId).toBe(id);
    expect(expenses[0]?.propertyId).toBe(id);
  });

  it('points out an expense with the same property, day, and amount', async () => {
    const { clusterId, person, draft, list } = await setUp();
    const { id } = await person('create_property', propertyInput(clusterId));
    await person('create_expense', {
      clusterId,
      propertyId: id,
      spentOn: '2026-08-02',
      amount: '45.10',
      category: 'repairs',
      vendor: 'THE HOME DEPOT',
    });
    await draft({ expenses: [filter({ property: id }), filter({ property: null, source: 'row 3' })] });
    const [same, shared] = (await list()).expenses;
    expect(same?.duplicateOf).toEqual({ vendor: 'THE HOME DEPOT', source: null });
    expect(shared?.duplicateOf).toBeNull();
  });

  it('points out the second draft of the same expense', async () => {
    const { draft, list } = await setUp();
    await draft({ properties: [MAPLE], expenses: [filter(), filter({ source: 'Email from Home Depot' })] });
    const [first, second] = (await list()).expenses;
    expect(first?.duplicateOf).toBeNull();
    expect(second?.duplicateOf).toEqual({ vendor: 'Home Depot', source: 'Expenses.xlsx, row 2' });
  });
});

describe('deciding', () => {
  it('adds the chosen records and throws away the rest', async () => {
    const { draft, list, decide, properties, expenses } = await setUp();
    await draft({ properties: [MAPLE], expenses: rows(3) });
    const drafts = await list();
    const [first, second, third] = drafts.expenses as [DraftExpense, DraftExpense, DraftExpense];
    expect(await decide([...drafts.properties, first, third], [second])).toEqual({
      properties: 1,
      expenses: 2,
    });
    const [maple] = await properties();
    expect(maple).toMatchObject({ street: '1204 Maple Street', city: 'Round Rock' });
    expect(await expenses()).toMatchObject([
      { propertyId: maple.id, amount: '3.00', vendor: 'Home Depot', category: 'supplies' },
      { propertyId: maple.id, amount: '1.00' },
    ]);
    expect(all(await list())).toEqual([]);
  });

  it('keeps every detail of a property', async () => {
    const { draft, list, decide, properties } = await setUp();
    const details = {
      county: 'Williamson',
      nickname: 'The yellow one',
      bedrooms: 3,
      bathrooms: 2.5,
      squareFeet: 1850,
      yearBuilt: 1998,
      purchasedOn: '2014-05-30',
      purchasePrice: '245000.00',
      notes: 'Two lines\nof notes',
      house: { style: 'ranch', walls: '#e2cfa8', roof: '#4a5868', door: '#c5533c', trees: 'oak' },
    };
    await draft({ properties: [{ ...MAPLE, ...details }] });
    await decide(all(await list()));
    expect((await properties())[0]).toMatchObject(details);
  });

  it('adds expenses to the property that was already there', async () => {
    const { clusterId, person, draft, list, decide, properties, expenses } = await setUp();
    const { id } = await person('create_property', propertyInput(clusterId, { street: '1204 Maple St' }));
    await draft({ properties: [MAPLE], expenses: [filter()] });
    expect(await decide(all(await list()))).toEqual({ properties: 0, expenses: 1 });
    expect(await properties()).toHaveLength(1);
    expect((await expenses())[0].propertyId).toBe(id);
  });

  it('refuses a record that changed after the person looked', async () => {
    const { draft, list, decide, expenses } = await setUp();
    await draft({ properties: [MAPLE], expenses: rows(2) });
    const seen = await list();
    await draft({ expenses: [filter({ amount: '9999.00' })] });
    expect(await errorCode(decide(all(seen)))).toBe('conflict');
    expect(await expenses()).toEqual([]);
    expect((await list()).expenses).toHaveLength(2);
  });

  it('leaves what was drafted after the person looked', async () => {
    const { draft, list, decide, properties } = await setUp();
    await draft({ properties: [MAPLE], expenses: [filter()] });
    const seen = await list();
    await draft({ expenses: [filter({ source: 'Expenses.xlsx, row 3', amount: '12.00' })] });
    await decide(all(seen));
    const [maple] = await properties();
    expect((await list()).expenses).toMatchObject([{ amount: '12.00', propertyId: maple.id }]);
  });

  it('happens once when two people press the button together', async () => {
    const { draft, list, decide, expenses } = await setUp();
    await draft({ properties: [MAPLE], expenses: [filter()] });
    const seen = all(await list());
    const results = await Promise.all([errorCode(decide(seen)), errorCode(decide(seen))]);
    expect(results.sort()).toEqual(['conflict', 'no error']);
    expect(await expenses()).toHaveLength(1);
  });

  it('refuses an expense whose property was left out', async () => {
    const { draft, list, decide, expenses } = await setUp();
    await draft({ properties: [MAPLE], expenses: [filter()] });
    const { properties, expenses: drafted } = await list();
    expect(await errorMessage(decide(drafted, properties))).toContain('Maple');
    expect(await expenses()).toEqual([]);
  });

  it('refuses more properties than the account has room for', async () => {
    const { draft, list, decide, properties } = await setUp();
    const four = [1, 2, 3, 4].map((n) => ({ ...MAPLE, name: `House ${n}`, street: `${n} Test Creek Dr` }));
    await draft({ properties: four });
    const drafts = await list();
    expect(drafts.room).toBe(3);
    expect(await errorCode(decide(drafts.properties))).toBe('limit_reached');
    expect(await properties()).toEqual([]);
    await decide(drafts.properties.slice(0, 3), drafts.properties.slice(3));
    expect(await properties()).toHaveLength(3);
  });

  it('is written down once, with who drafted it', async () => {
    const { clusterId, person, draft, list, decide } = await setUp();
    await draft({ properties: [MAPLE], expenses: rows(2) });
    await decide(all(await list()));
    const entries = await person('list_activity', { clusterId });
    expect(entries).toMatchObject([
      { person: 'Sam', agent: null, summary: 'Add 1 property and 2 expenses drafted by Claude' },
    ]);
  });

  it('can throw everything away', async () => {
    const { draft, list, decide, expenses } = await setUp();
    await draft({ properties: [MAPLE], expenses: rows(2) });
    await decide([], all(await list()));
    expect(all(await list())).toEqual([]);
    expect(await expenses()).toEqual([]);
  });

  it('writes down what was thrown away', async () => {
    const { clusterId, person, draft, list, decide } = await setUp();
    await draft({ properties: [MAPLE], expenses: rows(2) });
    await decide([], all(await list()));
    expect(await person('list_activity', { clusterId })).toMatchObject([
      { summary: 'Discard 3 records drafted by Claude' },
    ]);
  });

  it('clears away a property that was already there without writing anything down', async () => {
    const { clusterId, person, draft, list, decide } = await setUp();
    await person('create_property', propertyInput(clusterId, { street: '1204 Maple St' }));
    await draft({ properties: [MAPLE] });
    await decide(all(await list()));
    expect(all(await list())).toEqual([]);
    expect(await person('list_activity', { clusterId })).toHaveLength(1);
  });

  it('refuses an empty decision', async () => {
    const { decide } = await setUp();
    expect(await errorCode(decide([]))).toBe('invalid_input');
  });

  it("cannot touch another cluster's drafts", async () => {
    const { draft, list } = await setUp();
    await draft({ properties: [MAPLE] });
    const seen = await list();
    const ana = await createUser('Ana');
    const attempt = asPerson(ana)('decide_drafts', {
      clusterId: ana.clusterId,
      add: seen.properties.map(({ id }) => id),
      drop: [],
    });
    expect(await errorCode(attempt)).toBe('conflict');
    expect((await list()).properties).toHaveLength(1);
  });
});

describe('the mailbox', () => {
  const mailFor = async (user: TestUser) => (await asPerson(user)('get_home')).mailbox.drafts;

  it('says when records are waiting', async () => {
    const { sam, clusterId, draft } = await setUp();
    expect(await mailFor(sam)).toEqual([]);
    await draft({ properties: [MAPLE], expenses: rows(3) });
    expect(await mailFor(sam)).toEqual([{ clusterId, agent: 'Claude', properties: 1, expenses: 3 }]);
  });

  it('does not bother someone who cannot decide', async () => {
    const { clusterId, draft } = await setUp();
    const ana = await createUser('Ana');
    await addMember(clusterId, ana, 'viewer');
    await draft({ properties: [MAPLE] });
    expect(await mailFor(ana)).toEqual([]);
  });
});
