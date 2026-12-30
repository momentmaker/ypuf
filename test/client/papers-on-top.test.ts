import { describe, expect, it } from 'vitest';
import { papersOnTop } from '../../src/client/signing.ts';
import type { Signing } from '../../src/shared/signing.ts';

const NOW = new Date('2026-12-26T18:00:00Z');
const tenant = { id: 't', role: 'Tenant', email: 'lee@example.com', signedAt: null, declinedAt: null };
const owner = { id: 'o', role: 'Landlord', email: null, signedAt: null, declinedAt: null };
const signed = { ...tenant, signedAt: '2026-12-20T00:00:00Z' };
const paper = (id: string, status: Signing['status'], signers: object[] = [signed]) =>
  ({ id, status, expiresAt: '2027-01-20T00:00:00Z', signers }) as unknown as Signing;

describe('the papers on top', () => {
  it('start with what the owner has to sign, then what others have to', () => {
    const papers = [
      paper('done', 'done'),
      paper('theirs', 'out', [tenant, owner]),
      paper('no', 'declined'),
      paper('mine', 'out', [signed, owner]),
    ];
    expect(papersOnTop(papers, NOW).map(({ id }) => id)).toEqual(['mine', 'theirs', 'no', 'done']);
  });

  it('are filled up with signed ones, and never leave out an open one', () => {
    const done = Array.from({ length: 9 }, (_, i) => paper(`d${i}`, 'done'));
    const out = Array.from({ length: 7 }, (_, i) => paper(`o${i}`, 'out', [tenant]));
    expect(papersOnTop([...done, ...out.slice(0, 2)], NOW).map(({ id }) => id)).toEqual([
      'o0',
      'o1',
      'd0',
      'd1',
      'd2',
    ]);
    expect(papersOnTop([...done, ...out], NOW)).toHaveLength(7);
  });

  it('leave out what was taken back', () => {
    expect(papersOnTop([paper('gone', 'taken_back')], NOW)).toEqual([]);
  });
});
