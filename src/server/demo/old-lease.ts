import type { LeaseRead } from '../../shared/lease-reading.ts';

/**
 * What Claude really made of public/demo/old-lease.pdf, once. Nothing goes out from the demo, so everyone there gets the
 * same answer, whatever they add.
 */
export const OLD_LEASE_READ: LeaseRead = {
  problem: null,
  tenants: [
    { name: 'Nina Park', email: 'nina@example.com', phone: '512-555-0148' },
    { name: 'Omar Haddad', email: null, phone: '512-555-0171' },
  ],
  startsOn: '2024-02-01',
  endsOn: '2026-01-31',
  rent: '1475.00',
  dueDay: 1,
  graceDays: 2,
  deposit: '1675.00',
  petDeposit: '250.00',
  street: '815 Fourth St, Unit C',
  zip: '78664',
  notes: [
    'One cat may live in the home; any other animal needs the landlord’s written permission.',
    'Tenant pays electricity and internet.',
    'Landlord pays water, trash, and pest control and has the grass cut.',
    'Rent received after the 3rd costs $60.00 more.',
    'Rent rose to $1,475.00 a month from February 1, 2025.',
    'After the two-year term the lease continues month to month until either side gives a month of written notice.',
    'The home has one parking space behind the building.',
  ],
  pages: { tenants: 1, startsOn: 1, endsOn: 1, rent: 3, dueDay: 1, graceDays: 1, deposit: 1 },
  leftOut: 0,
  unsure: [],
};
