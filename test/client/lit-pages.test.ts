import { describe, expect, it } from 'vitest';
import { litPages } from '../../src/client/lit-pages.ts';
import type { HomeProperty } from '../../src/shared/home.ts';

const home = (kind: string, waitsUntil: string | null = null): HomeProperty =>
  ({ needs: [{ kind, waitsUntil }] }) as unknown as HomeProperty;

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
});
