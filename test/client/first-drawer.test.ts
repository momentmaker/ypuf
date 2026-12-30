import { describe, expect, it } from 'vitest';
import { firstDrawer } from '../../src/client/first-drawer.ts';
import type { LeaseDetail } from '../../src/shared/records.ts';

const TODAY = '2026-12-29';

const lease = (fields: Partial<LeaseDetail> = {}) =>
  ({
    movedOutOn: null,
    depositSettledOn: null,
    deposit: '1850.00',
    deadlines: [],
    condition: { notes: [], photos: [] },
    ...fields,
  }) as unknown as LeaseDetail;

const NOTHING = { hasPaperProblem: false, isAboutRent: false };
const isEnding = { deadlines: [{ kind: 'lease_end', due: '2027-01-31' }] } as Partial<LeaseDetail>;
const isOut = { movedOutOn: '2026-12-20' };
const lastPhotos = { condition: { notes: [], photos: [{ moment: 'out', room: 'Kitchen' }] } };

describe('the drawer of a lease that is open at first', () => {
  it.each<[string, Partial<LeaseDetail>, Partial<typeof NOTHING>, string | null]>([
    ['none while all is well', {}, {}, null],
    ['the lease when it ends soon', isEnding, {}, 'lease'],
    [
      'the papers when the upload failed, even if the lease ends soon',
      isEnding,
      { hasPaperProblem: true },
      'papers',
    ],
    ['the rooms when they just left, before anybody settles the deposit', isOut, {}, 'rooms'],
    [
      'the lease once there are photos and the deposit is open',
      { ...isOut, ...lastPhotos } as never,
      {},
      'lease',
    ],
    ['the lease for somebody who came to change the rent', isOut, { isAboutRent: true }, 'lease'],
    ['none once the deposit is settled', { ...isOut, depositSettledOn: '2026-12-28' }, {}, null],
  ])('is %s', (_, fields, about, expected) => {
    expect(firstDrawer(lease(fields), { ...NOTHING, ...about }, TODAY)).toBe(expected);
  });
});
