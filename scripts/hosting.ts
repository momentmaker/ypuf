import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { type Hosting, parseHosting } from './hosting-settings.ts';

const FILE = join(import.meta.dirname, '..', 'hosting.json');

/** While developing. The limits are the ones at ypuf.com, so that they get noticed when they're in the way. */
export const ON_THIS_COMPUTER: Hosting = {
  name: 'ypuf',
  address: 'http://localhost:8787',
  databaseId: '00000000-0000-4000-8000-000000000000',
  countiesDatabaseId: '00000000-0000-4000-8000-000000000001',
  emailFrom: 'ypuf@localhost',
  people: 'anyone',
  contactEmail: 'upgrade@ypuf.com',
  inboxDomain: '',
  isDemo: '',
  propertyLimit: '3',
  storageLimitMb: '1024',
  backupRequestsPerHour: '40',
};

/** The install that this copy of ypuf puts online. Null when it only runs on this computer. */
export function readHosting(): Hosting | null {
  return existsSync(FILE) ? parseHosting(readFileSync(FILE, 'utf8')) : null;
}
