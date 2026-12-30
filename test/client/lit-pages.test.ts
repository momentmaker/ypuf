import { describe, expect, it } from 'vitest';
import { litPages } from '../../src/client/lit-pages.ts';
import type { Home, HomeProperty } from '../../src/shared/home.ts';

const home = (kind: string, waitsUntil: string | null = null): HomeProperty =>
  ({ needs: [{ kind, waitsUntil }] }) as unknown as HomeProperty;
const mailbox = (more: object = {}): Home['mailbox'] =>
  ({
    drafts: [],
    unfiledReceipts: 0,
    requests: [],
    bills: [],
    invitations: [],
    backupProblem: null,
    waitsUntil: null,
    ...more,
  }) as Home['mailbox'];

describe('pages with a lit window', () => {
  it.each([
    ['rent', '/rent'],
    ['deadline', '/rent'],
    ['bill', '/bills'],
    ['repair', '/repairs'],
    ['signing', '/papers'],
    ['application', '/listings'],
    ['protest', '/taxes'],
    ['hearing', '/taxes'],
    ['receipt', '/expenses'],
  ])('a need of the kind %s lights %s', (kind, page) => {
    expect([...litPages([home(kind)])]).toEqual([page]);
  });

  it('are none for what can wait, for an offer, and while the homes load', () => {
    expect(litPages([home('bill', '2027-01-20'), home('offer')]).size).toBe(0);
    expect(litPages(undefined).size).toBe(0);
  });

  it.each<[string, object, string[]]>([
    ['receipts to file', { unfiledReceipts: 5 }, ['/mailbox']],
    ['a bill for every property', { bills: [{ waitsUntil: null }] }, ['/bills', '/mailbox']],
    ['a bill that can wait', { bills: [{ waitsUntil: '2027-01-20' }] }, []],
    ['receipts put off until tomorrow', { unfiledReceipts: 5, waitsUntil: '2026-12-31' }, []],
    ['nothing', {}, []],
  ])('are lit by the mailbox like the one on the street: %s', (_, more, pages) => {
    expect([...litPages([], mailbox(more))]).toEqual(pages);
  });
});
