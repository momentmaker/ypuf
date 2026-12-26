import { describe, expect, it } from 'vitest';
import {
  asksBefore,
  emptyGroup,
  emptyPart,
  groupToSend,
  leaseFor,
  newLink,
  partToSend,
  type TypedPart,
} from '../../src/client/applicant-draft.ts';
import type { ApplicationDetail } from '../../src/shared/applying.ts';

const typed = (fields: Partial<TypedPart> = {}): TypedPart => ({
  ...emptyPart(' Dana Ruiz '),
  phone: '512-555-0133',
  email: 'dana@example.com',
  address: '9 Old Mill Rd',
  livedThere: 'over_2',
  income: '$4,200',
  incomeFrom: 'Nurse',
  ...fields,
});

describe('what an applicant types', () => {
  it('goes out without spaces, commas, and dollar signs, and with nothing for what they left empty', () => {
    expect(partToSend(typed(), ' Dana Ruiz')).toMatchObject({
      name: 'Dana Ruiz',
      about: { income: '4200', rentNow: null, landlord: null, before: null, more: null },
      signature: 'Dana Ruiz',
    });
  });

  it('has the home before only when they haven’t been in this one for 2 years', () => {
    // #given
    const before = { addressBefore: '3 Hill St', landlordBefore: '' };
    // #then
    const sent = (['over_2', 'under_2'] as const).map(
      (livedThere) => partToSend(typed({ ...before, livedThere }), 'Dana').about.before,
    );
    expect(sent).toEqual([null, { address: '3 Hill St', landlord: null }]);
  });

  it('asks about the home before only once they said how long', () => {
    expect(['', 'under_1', 'over_2'].map((livedThere) => asksBefore(typed({ livedThere })))).toEqual([
      false,
      true,
      false,
    ]);
  });

  it.each(['about 4000', '-5'])('isn’t sent with “%s” for the income', (income) => {
    expect(() => partToSend(typed({ income }), 'Dana')).toThrow(/Write the amount/);
  });
});

describe('who would live there', () => {
  it('leaves out a line for an adult that nobody filled in', () => {
    const others = [
      { key: 'a', name: ' Lee Park' },
      { key: 'b', name: ' ' },
    ];
    expect(groupToSend({ ...emptyGroup(), others, people: '3' })).toEqual({
      others: ['Lee Park'],
      group: { moveInOn: null, people: 3, pets: null },
    });
  });
});

describe('the link of an application', () => {
  it('fits into an address, and is another one each time', () => {
    const links = Array.from({ length: 50 }, newLink);
    expect([new Set(links).size, links.every((link) => /^[\w-]{22}$/.test(link))]).toEqual([50, true]);
  });
});

describe('the lease after a yes', () => {
  it('starts with who they are and what the ad said', () => {
    // #given
    const application = {
      terms: { rent: '1525.00', deposit: null },
      group: { moveInOn: '2027-02-01', people: 2, pets: null },
      applicants: [{ name: 'Dana Ruiz', email: 'dana@example.com', phone: null }],
    } as unknown as ApplicationDetail;
    // #then
    expect(leaseFor(application)).toMatchObject({
      tenants: [{ name: 'Dana Ruiz', email: 'dana@example.com', phone: '' }],
      startsOn: '2027-02-01',
      rent: '1525.00',
      deposit: '',
    });
  });
});
