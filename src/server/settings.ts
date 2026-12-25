export const UNLIMITED = Number.MAX_SAFE_INTEGER;

const BYTES_PER_MB = 1024 * 1024;

export interface Settings {
  appUrl: string;
  propertyLimit: number;
  storageLimitBytes: number;
  backupRequestsPerHour: number;
  /** For each person. */
  receiptReadsPerMonth: number;
  /** For everyone together, in any 31 days. */
  rentLookupsPerMonth: number;
  /** Who may make an account. Null when anyone may. */
  people: ReadonlySet<string> | null;
  /** Strangers see the front page and can ask to hear when it opens, but only `people` can sign in. */
  isOpeningSoon: boolean;
  contactEmail: string | null;
  emailFrom: string;
  /** Where emailed receipts arrive. Null when email isn't set up to come in. */
  inboxDomain: string | null;
  /** Where anyone can read the code. Null when nobody said. */
  sourceUrl: string | null;
  /** Who answers for this install. Null leaves out the privacy policy and the terms. */
  runBy: string | null;
  /** The state whose law the terms follow. */
  lawOf: string | null;
  /** Anyone may look around in made-up rentals, and nothing leaves: no email goes out, and no backup. */
  isDemo: boolean;
}

type SettingVars = Record<
  | 'APP_URL'
  | 'PROPERTY_LIMIT'
  | 'STORAGE_LIMIT_MB'
  | 'BACKUP_REQUESTS_PER_HOUR'
  | 'RECEIPT_READS_PER_MONTH'
  | 'RENT_LOOKUPS_PER_MONTH'
  | 'PEOPLE'
  | 'OPENING_SOON'
  | 'CONTACT_EMAIL'
  | 'EMAIL_FROM'
  | 'INBOX_DOMAIN'
  | 'SOURCE_URL'
  | 'RUN_BY'
  | 'LAW_OF'
  | 'DEMO',
  string
>;

function readLimit(name: string, value: string): number {
  if (value === 'unlimited') return UNLIMITED;
  if (!/^\d+$/.test(value)) {
    throw new Error(`${name} must be a whole number or "unlimited", but it is ${JSON.stringify(value)}`);
  }
  return Number(value);
}

export function readSettings(vars: SettingVars): Settings {
  const storageLimitMb = readLimit('STORAGE_LIMIT_MB', vars.STORAGE_LIMIT_MB);
  return {
    appUrl: vars.APP_URL,
    propertyLimit: readLimit('PROPERTY_LIMIT', vars.PROPERTY_LIMIT),
    storageLimitBytes: storageLimitMb === UNLIMITED ? UNLIMITED : storageLimitMb * BYTES_PER_MB,
    backupRequestsPerHour: readLimit('BACKUP_REQUESTS_PER_HOUR', vars.BACKUP_REQUESTS_PER_HOUR),
    receiptReadsPerMonth: readLimit('RECEIPT_READS_PER_MONTH', vars.RECEIPT_READS_PER_MONTH),
    rentLookupsPerMonth: readLimit('RENT_LOOKUPS_PER_MONTH', vars.RENT_LOOKUPS_PER_MONTH),
    people: vars.PEOPLE === 'anyone' ? null : new Set(vars.PEOPLE.toLowerCase().split(/\s*,\s*/)),
    isOpeningSoon: vars.OPENING_SOON === 'on',
    contactEmail: vars.CONTACT_EMAIL || null,
    emailFrom: vars.EMAIL_FROM,
    inboxDomain: vars.INBOX_DOMAIN || null,
    sourceUrl: vars.SOURCE_URL || null,
    runBy: vars.RUN_BY || null,
    lawOf: vars.LAW_OF || null,
    isDemo: vars.DEMO === 'on',
  };
}
