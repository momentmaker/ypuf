import { env } from 'cloudflare:workers';
import { onUserCreated } from '../src/server/accounts.ts';
import type { AccountContext, Actor, EmailMessage } from '../src/server/context.ts';
import { AppError, type ErrorCode } from '../src/server/errors.ts';
import { execute } from '../src/server/execute.ts';
import { receiveUpload, type StoredFile } from '../src/server/files.ts';
import { readSettings } from '../src/server/settings.ts';
import { createVault } from '../src/server/vault.ts';
import type { LabelRead } from '../src/shared/equipment.ts';
import type { LeaseRead } from '../src/shared/lease-reading.ts';
import type { ReceiptRead } from '../src/shared/receipt-reading.ts';

export const NOW = new Date('2026-12-23T18:00:00.000Z');

/** What every receipt says in a test that doesn't bring its own reader. */
export const PAINT_READ: ReceiptRead = {
  problem: null,
  vendor: 'Hill Country Paint',
  spentOn: '2026-12-20',
  amount: '86.42',
  description: 'Paint and rollers',
  category: 'repairs',
  street: '100 Test Creek Dr',
  zip: '78664',
  unsure: [],
};

/** What Claude would say about the label of a water heater. */
export const HEATER_READ: LabelRead = {
  problem: null,
  kind: 'water_heater',
  brand: 'Everwarm',
  model: 'EW-40',
  serial: 'A1409',
  madeOn: '2014-09',
  unsure: ['madeOn'],
};

/** What Claude would say about a lease that somebody signed on paper. */
export const PAPER_LEASE_READ: LeaseRead = {
  problem: null,
  tenants: [{ name: 'Marcus Bell', email: 'marcus@example.com', phone: '512-555-0123' }],
  startsOn: '2026-02-01',
  endsOn: '2027-01-31',
  rent: '1825.00',
  dueDay: 1,
  graceDays: 4,
  deposit: '2095.00',
  petDeposit: '300.00',
  street: '100 Test Creek Dr',
  zip: '78664',
  notes: ['One dog is allowed.'],
  pages: { rent: 7 },
  unsure: [],
};

export interface TestUser {
  id: string;
  email: string;
  name: string;
  clusterId: string;
}

export const sentEmails: EmailMessage[] = [];

/** What went to the companies behind browsers. Each phone in a test reads its own out of it. */
export const pushed: Request[] = [];

/** Stands in for those companies. The end of an address says how it goes there. */
export async function pushService(request: Request): Promise<Response> {
  if (request.url.endsWith('-broken')) throw new Error('Nobody answers there');
  if (request.url.endsWith('-gone')) return new Response('Gone', { status: 410 });
  pushed.push(request);
  return new Response(null, { status: 201 });
}

let userCount = 0;

export async function createUser(name = 'Sam', options: { emailVerified?: boolean } = {}): Promise<TestUser> {
  const id = crypto.randomUUID();
  userCount += 1;
  const email = `${name.toLowerCase()}-${userCount}-${id.slice(0, 8)}@example.com`;
  const now = NOW.toISOString();
  await env.DB.prepare(
    'INSERT INTO "user" (id, name, email, emailVerified, createdAt, updatedAt) VALUES (?, ?, ?, ?, ?, ?)',
  )
    .bind(id, name, email, options.emailVerified === false ? 0 : 1, now, now)
    .run();
  await onUserCreated(env.DB, id, NOW);
  const row = await env.DB.prepare('SELECT cluster_id AS clusterId FROM memberships WHERE user_id = ?')
    .bind(id)
    .first<{ clusterId: string }>();
  if (!row) throw new Error('A new user should have a cluster');
  return { id, email, name, clusterId: row.clusterId };
}

// biome-ignore lint/suspicious/noExplicitAny: tests read many different result shapes
export type Caller = (operation: string, input?: Record<string, unknown>) => Promise<any>;

type Vars = Partial<Cloudflare.Env>;

interface CallOptions {
  now?: Date;
  vars?: Vars;
  /** Stand-ins for what a test wants to watch or break. */
  tools?: Partial<AccountContext>;
}

export function contextFor(actor: Actor, now = NOW, vars: Vars = {}): AccountContext {
  return {
    db: env.DB,
    counties: env.COUNTIES ?? null,
    files: env.FILES,
    settings: readSettings({ ...env, ...vars }),
    actor,
    now,
    sendEmail: async (message) => {
      sentEmails.push(message);
    },
    vault: createVault(env.BETTER_AUTH_SECRET),
    sendToBucket: async () => {
      throw new Error('This test did not set up a bucket');
    },
    sendToPushService: pushService,
    askWeather: async () => {
      throw new Error('This test did not set up a weather service');
    },
    readReceipt: async () => PAINT_READ,
    readLabel: async () => HEATER_READ,
    readLease: async () => PAPER_LEASE_READ,
    askRents: async () => ({ comparables: [] }),
    drawPaper: async (paper, signatures) =>
      new TextEncoder().encode(`%PDF-1.7 ${JSON.stringify([paper, signatures])}`),
    ownPdf: {
      check: async () => ({ pages: 2, isLocked: false }),
      fill: async (_, boxes) => new TextEncoder().encode(`%PDF-1.7 ${JSON.stringify(boxes)}`),
      sign: async (bytes, marks, end, signatures) =>
        new TextEncoder().encode(
          `${new TextDecoder().decode(bytes)} ${JSON.stringify([marks, end, signatures])}`,
        ),
    },
    readBooklet: async (edition) => new TextEncoder().encode(`%PDF-1.7 the booklet of ${edition}`),
    readGovernmentRents: async (zip) =>
      zip.startsWith('78') ? { year: 2026, rents: { '78664': [1420, 1510, 1790, 2270, 2670] } } : null,
  };
}

/** Sends bytes to the link that create_upload returned. */
export function sendFile(
  uploadUrl: string,
  bytes: Uint8Array<ArrayBuffer>,
  options: CallOptions = {},
): Promise<StoredFile> {
  const token = uploadUrl.split('/').at(-1) ?? '';
  const { actor: _, ...base } = contextFor(
    { userId: '', agentName: null, canWrite: false },
    options.now,
    options.vars,
  );
  return receiveUpload({ ...base, ...options.tools }, token, new Response(bytes).body);
}

function callAs(actor: Actor, { now, vars, tools }: CallOptions): Caller {
  return (operation, input = {}) => execute({ ...contextFor(actor, now, vars), ...tools }, operation, input);
}

export function asPerson(user: TestUser, options: CallOptions = {}): Caller {
  return callAs({ userId: user.id, agentName: null, canWrite: true }, options);
}

export function asAgent(user: TestUser, options: CallOptions & { canWrite?: boolean } = {}): Caller {
  return callAs({ userId: user.id, agentName: 'Claude', canWrite: options.canWrite ?? true }, options);
}

export async function addMember(clusterId: string, user: TestUser, role: string): Promise<void> {
  await env.DB.prepare('INSERT INTO memberships (cluster_id, user_id, role, created_at) VALUES (?, ?, ?, ?)')
    .bind(clusterId, user.id, role, NOW.toISOString())
    .run();
}

export function propertyInput(clusterId: string, overrides: Record<string, unknown> = {}) {
  return {
    clusterId,
    street: '100 Test Creek Dr',
    city: 'Round Rock',
    state: 'TX',
    zip: '78664',
    kind: 'single_family',
    ...overrides,
  };
}

export function leaseInput(propertyId: string, overrides: Record<string, unknown> = {}) {
  return {
    propertyId,
    tenants: [{ name: 'Dana Ruiz', email: 'dana@example.com' }],
    startsOn: '2026-10-01',
    endsOn: '2027-09-30',
    rent: '1850.00',
    deposit: '1850.00',
    countFrom: '2026-10-01',
    ...overrides,
  };
}

export async function errorCode(attempt: Promise<unknown>): Promise<ErrorCode | 'no error'> {
  try {
    await attempt;
    return 'no error';
  } catch (error) {
    if (error instanceof AppError) return error.code;
    throw error;
  }
}

export async function errorMessage(attempt: Promise<unknown>): Promise<string> {
  try {
    await attempt;
    return 'no error';
  } catch (error) {
    if (error instanceof AppError) return error.message;
    throw error;
  }
}
