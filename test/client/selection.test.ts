import { describe, expect, it } from 'vitest';
import { groupDrafts, leftovers, select, toAdd } from '../../src/client/selection.ts';
import type { DraftExpense, DraftList, DraftProperty } from '../../src/shared/records.ts';

const house = (id: string, fields: Partial<DraftProperty> = {}): DraftProperty => ({
  id,
  name: id,
  street: `${id} Street`,
  city: 'Austin',
  state: 'TX',
  zip: '78704',
  kind: 'single_family',
  agent: 'Claude',
  propertyId: null,
  ...fields,
});

const cost = (id: string, fields: Partial<DraftExpense> = {}): DraftExpense => ({
  id,
  source: `row ${id}`,
  agent: 'Claude',
  spentOn: '2026-08-02',
  amount: '45.10',
  category: 'supplies',
  property: null,
  propertyId: null,
  propertyDraftId: null,
  duplicateOf: null,
  ...fields,
});

const at = (draft: DraftProperty) => ({
  property: draft.name,
  propertyDraftId: draft.id,
  propertyId: draft.propertyId,
});

const maple = house('maple');
const oak = house('oak');
const known = house('elm', { propertyId: 'elm-in-ypuf' });
const LOOK_ALIKE = { vendor: 'Home Depot', source: null };

const list = (fields: Partial<DraftList>): DraftList => ({
  properties: [],
  expenses: [],
  room: 3,
  ...fields,
});
const none = new Map<string, boolean>();
const sorted = (ids: Iterable<string>) => [...ids].sort();

describe('what starts out ticked', () => {
  it('is everything that is new', () => {
    const drafts = list({ properties: [maple], expenses: [cost('1', at(maple)), cost('2')] });
    const { properties, expenses } = select(drafts, none);
    expect([sorted(properties), sorted(expenses)]).toEqual([['maple'], ['1', '2']]);
  });

  it('leaves out what looks like something already there', () => {
    const drafts = list({ expenses: [cost('1'), cost('2', { duplicateOf: LOOK_ALIKE })] });
    expect(sorted(select(drafts, none).expenses)).toEqual(['1']);
  });

  it('stops at the properties the account has room for', () => {
    const drafts = list({
      properties: [maple, oak],
      expenses: [cost('1', at(maple)), cost('2', at(oak))],
      room: 1,
    });
    const { properties, expenses } = select(drafts, none);
    expect([sorted(properties), sorted(expenses)]).toEqual([['maple'], ['1']]);
  });

  it('is everything when there is no limit', () => {
    expect(select(list({ properties: [maple, oak], room: null }), none).properties.size).toBe(2);
  });

  it('never counts a property that is already in ypuf as new', () => {
    const drafts = list({ properties: [known, maple], room: 1 });
    expect(sorted(select(drafts, none).properties)).toEqual(['maple']);
  });
});

describe('changing what is ticked', () => {
  const drafts = list({ properties: [maple, oak], expenses: [cost('1', at(maple)), cost('2', at(oak))] });

  it('leaves out the expenses of a property that is left out', () => {
    const { properties, expenses } = select(drafts, new Map([['maple', false]]));
    expect([sorted(properties), sorted(expenses)]).toEqual([['oak'], ['2']]);
  });

  it('does not tick another property when one is unticked to make room', () => {
    const { properties } = select({ ...drafts, room: 1 }, new Map([['maple', false]]));
    expect(properties.size).toBe(0);
  });

  it('adds a look-alike when the person says so', () => {
    const lookAlike = list({ expenses: [cost('1', { duplicateOf: LOOK_ALIKE })] });
    expect(select(lookAlike, new Map([['1', true]])).expenses.size).toBe(1);
  });

  it('cannot add an expense whose property is gone', () => {
    const lost = list({ expenses: [cost('1', { property: 'Maple' })] });
    expect(select(lost, new Map([['1', true]])).expenses.size).toBe(0);
  });
});

describe('what gets sent', () => {
  it('links the expenses of a property that is already in ypuf', () => {
    const drafts = list({ properties: [known], expenses: [cost('1', at(known))] });
    expect(sorted(toAdd(drafts, select(drafts, none)))).toEqual(['1', 'elm']);
  });

  it('throws away only what is not ticked', () => {
    const drafts = list({ properties: [maple, oak], expenses: [cost('1', at(maple)), cost('2', at(oak))] });
    expect(sorted(leftovers(drafts, select(drafts, new Map([['oak', false]]))))).toEqual(['2', 'oak']);
    expect(leftovers(drafts, select(drafts, none))).toEqual([]);
  });

  it('keeps a known property while its expenses wait to be added', () => {
    const drafts = list({ properties: [known], expenses: [cost('1', at(known)), cost('2', at(known))] });
    expect(leftovers(drafts, select(drafts, new Map([['1', false]])))).toEqual(['1']);
  });

  it('throws a known property away with the last of its expenses', () => {
    const drafts = list({ properties: [known], expenses: [cost('1', at(known))] });
    expect(sorted(leftovers(drafts, select(drafts, new Map([['1', false]]))))).toEqual(['1', 'elm']);
  });
});

describe('groups', () => {
  const nameOf = (id: string) => ({ 'elm-in-ypuf': 'The elm house', 'ash-in-ypuf': '9 Ash Lane' })[id];

  it('puts each expense under its property, with shared costs last', () => {
    const drafts = list({
      properties: [known, maple],
      expenses: [
        cost('shared'),
        cost('1', at(maple)),
        cost('2', at(known)),
        cost('3', { property: 'ash-in-ypuf', propertyId: 'ash-in-ypuf' }),
        cost('4', { property: 'elm-in-ypuf', propertyId: 'elm-in-ypuf' }),
        cost('5', { property: 'Gone' }),
      ],
    });
    const groups = groupDrafts(drafts, nameOf);
    expect(groups.map(({ kind, name, expenses }) => [kind, name, expenses.map(({ id }) => id)])).toEqual([
      ['new', 'maple Street', ['1']],
      ['known', 'The elm house', ['2', '4']],
      ['known', '9 Ash Lane', ['3']],
      ['lost', 'Gone', ['5']],
      ['shared', 'Shared by all', ['shared']],
    ]);
  });

  it('puts look-alikes first, so they are seen', () => {
    const drafts = list({
      expenses: [cost('1'), cost('2', { duplicateOf: LOOK_ALIKE }), cost('3')],
    });
    expect(groupDrafts(drafts, nameOf)[0]?.expenses.map(({ id }) => id)).toEqual(['2', '1', '3']);
  });
});
