import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { type Hosting, parseHosting } from './hosting-settings.ts';

/** For a second install, such as a demo: HOSTING=demo reads hosting.demo.json and secrets.demo.env. */
const INSTALL = process.env.HOSTING ? `.${process.env.HOSTING}` : '';
export const HOSTING_FILE = `hosting${INSTALL}.json`;
export const SECRETS_FILE = `secrets${INSTALL}.env`;
const FILE = join(import.meta.dirname, '..', HOSTING_FILE);

/** Only looks whether it's there. */
export function hasLocalSecret(name: string): boolean {
  const file = join(import.meta.dirname, '..', '.dev.vars');
  return existsSync(file) && new RegExp(`^${name}=.`, 'm').test(readFileSync(file, 'utf8'));
}

/** While developing. The limits are the ones at ypuf.com, so that they get noticed when they're in the way. */
export const ON_THIS_COMPUTER: Hosting = {
  name: 'ypuf',
  address: 'http://localhost:8787',
  databaseId: '00000000-0000-4000-8000-000000000000',
  countiesDatabaseId: '00000000-0000-4000-8000-000000000001',
  emailFrom: 'ypuf@localhost',
  people: 'anyone',
  isOpeningSoon: '',
  contactEmail: 'upgrade@ypuf.com',
  inboxDomain: '',
  sourceUrl: '',
  runNear: '',
  runBy: 'momentmaker',
  lawOf: 'Texas',
  isDemo: process.env.DEMO === 'on' ? 'on' : '',
  propertyLimit: '3',
  storageLimitMb: '1024',
  backupRequestsPerHour: '40',
  receiptReadsPerMonth: '100',
  rentLookupsPerMonth: '45',
};

/** The install that this copy of ypuf puts online. Null when it only runs on this computer. */
export function readHosting(): Hosting | null {
  return existsSync(FILE) ? parseHosting(readFileSync(FILE, 'utf8'), HOSTING_FILE) : null;
}
