export const UNLIMITED = Number.MAX_SAFE_INTEGER;

const BYTES_PER_MB = 1024 * 1024;

export interface Settings {
  appUrl: string;
  propertyLimit: number;
  storageLimitBytes: number;
  backupRequestsPerHour: number;
  contactEmail: string | null;
  emailFrom: string;
}

type SettingVars = Record<
  | 'APP_URL'
  | 'PROPERTY_LIMIT'
  | 'STORAGE_LIMIT_MB'
  | 'BACKUP_REQUESTS_PER_HOUR'
  | 'CONTACT_EMAIL'
  | 'EMAIL_FROM',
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
    contactEmail: vars.CONTACT_EMAIL || null,
    emailFrom: vars.EMAIL_FROM,
  };
}
