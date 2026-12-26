import { applyFor } from '../src/server/applying.ts';
import { APPLICANT_CONSENT_VERSION, type MyApplication } from '../src/shared/applying.ts';
import { PAPER_TERMS_VERSION } from '../src/shared/papers/index.ts';
import { type Caller, contextFor, NOW } from './support.ts';

/** How the owner in these tests chooses. */
export const RULES = {
  fee: '0',
  income: 'At least 3 times the rent, together.',
  rentalHistory: 'No eviction in the last 5 years.',
  credit: 'No unpaid debt to a landlord.',
  criminal: 'Convictions, one by one.',
};

export const PHONE = { ip: '203.0.113.9', browser: 'A phone' };

/** What somebody without an account can reach. */
export function strangerAt(now = NOW, tools: Partial<ReturnType<typeof contextFor>> = {}) {
  const { actor: _, ...base } = contextFor({ userId: '', agentName: null, canWrite: false }, now);
  return { ...base, ...tools };
}

export const newLink = (): string =>
  Buffer.from(crypto.getRandomValues(new Uint8Array(16))).toString('base64url');

export const part = (name: string, about: Record<string, unknown> = {}) => ({
  name,
  email: `${name.split(' ')[0]?.toLowerCase()}@example.com`,
  phone: '(512) 555-0133',
  about: {
    address: '9 Old Mill Rd, Austin, TX 78704',
    livedThere: 'over_2',
    rentNow: '1400.00',
    landlord: 'Kim Hart, (512) 555-0177',
    leaving: null,
    before: null,
    income: '4200.00',
    incomeFrom: 'Nurse at a clinic since 2021',
    more: null,
    ...about,
  },
  signature: name,
  consentVersion: APPLICANT_CONSENT_VERSION,
});

interface Applying {
  token?: string;
  others?: string[];
  group?: Record<string, unknown>;
  about?: Record<string, unknown>;
  now?: Date;
  /** What the ad said when they opened the form, where that's something else. */
  seen?: Record<string, unknown>;
}

/** Agrees to the papers, writes down the rules, and puts the ad on the sign. Resolves to the code. */
export async function openForAll(call: Caller, clusterId: string, listingId: string): Promise<string> {
  await call('agree_to_papers', { version: PAPER_TERMS_VERSION });
  await call('save_usual_answers', { clusterId, paper: 'application', answers: RULES });
  const { url } = await call('take_applications', { listingId, isOn: true });
  return url.split('/').at(-1);
}

export function apply(
  code: string,
  listingId: string,
  name: string,
  { token = newLink(), others = [], group = {}, about = {}, now = NOW, seen = {} }: Applying = {},
): Promise<MyApplication> {
  const body = {
    token,
    seen: {
      address: '100 Test Creek Dr, Round Rock, TX 78664',
      rent: '1850.00',
      deposit: '1850.00',
      landlord: 'Sam',
      ...RULES,
      ...seen,
    },
    me: part(name, about),
    group: { moveInOn: '2027-02-01', people: 1 + others.length, pets: null, ...group },
    others,
  };
  return applyFor(strangerAt(now), code, listingId, body, PHONE);
}
