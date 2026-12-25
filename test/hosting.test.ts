import { describe, expect, it } from 'vitest';
import example from '../hosting.example.json';
import { parseHosting } from '../scripts/hosting-settings.ts';

const HOSTING = {
  address: 'https://rentals.example.com',
  databaseId: '5f0c1c9e-3a77-4a58-9f0e-0c7f7a1d2b3c',
  emailFrom: 'hello@example.com',
  people: ['owner@example.com'],
};

const parse = (changes: Record<string, unknown> = {}) =>
  parseHosting(JSON.stringify({ ...HOSTING, ...changes }));

describe('the settings of an install', () => {
  it('has no limits unless the owner sets them, because it is their own', () => {
    expect(parse()).toEqual({
      ...HOSTING,
      name: 'ypuf',
      isDemo: '',
      people: 'owner@example.com',
      isOpeningSoon: '',
      countiesDatabaseId: null,
      contactEmail: '',
      inboxDomain: '',
      sourceUrl: '',
      runNear: '',
      runBy: '',
      lawOf: '',
      propertyLimit: 'unlimited',
      storageLimitMb: 'unlimited',
      backupRequestsPerHour: '40',
      receiptReadsPerMonth: '100',
      rentLookupsPerMonth: '45',
    });
  });

  it('takes limits as plain numbers', () => {
    expect(parse({ propertyLimit: 3, storageLimitMb: 1024 })).toMatchObject({
      propertyLimit: '3',
      storageLimitMb: '1024',
    });
  });

  it('drops a slash at the end of the address, because sign-in compares it exactly', () => {
    expect(parse({ address: 'https://rentals.example.com/' }).address).toBe('https://rentals.example.com');
  });

  it.each([
    ['an address without https', { address: 'http://rentals.example.com' }, 'address'],
    ['an address with more after it', { address: 'https://example.com/rentals' }, 'address'],
    ['a missing database', { databaseId: undefined }, 'databaseId'],
    ['a database name in place of its ID', { databaseId: 'ypuf' }, 'databaseId'],
    ['a sender that is not an email address', { emailFrom: 'example.com' }, 'emailFrom'],
    ['leaving out who may come in', { people: undefined }, 'people'],
    ['an empty list of people', { people: [] }, 'people'],
    ['a limit that is not a number', { propertyLimit: 'lots' }, 'propertyLimit'],
    ['an inbox that is an address, not a domain', { inboxDomain: 'receipts@example.com' }, 'inboxDomain'],
    ['source code that is not at a web address', { sourceUrl: 'my-code' }, 'sourceUrl'],
    ['a region without its provider', { runNear: 'us-east-1' }, 'runNear'],
    ['a privacy policy with nobody to write to', { runBy: 'Sam Rivera' }, 'contactEmail'],
    ['opening soon when it is open already', { people: 'anyone', isOpeningSoon: true }, 'isOpeningSoon'],
    ['a misspelled setting', { propertyLimits: 5 }, 'propertyLimits'],
  ])('refuses %s, and names the setting', (_what, changes, name) => {
    expect(() => parse(changes)).toThrow(name);
  });

  it('can be open to anyone', () => {
    expect(parse({ people: 'anyone' }).people).toBe('anyone');
  });

  it('can run near its database', () => {
    expect(parse({ runNear: 'aws:us-east-1' }).runNear).toBe('aws:us-east-1');
  });

  it('says so when the file is not JSON', () => {
    expect(() => parseHosting('{ "address": ')).toThrow('hosting.json is not valid JSON');
  });

  it('refuses the example until the database is filled in', () => {
    expect(() => parseHosting(JSON.stringify(example))).toThrow('databaseId');
    expect(parseHosting(JSON.stringify({ ...example, databaseId: HOSTING.databaseId }))).toBeTruthy();
  });
});
