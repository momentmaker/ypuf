import { env } from 'cloudflare:workers';
import { onUserCreated } from '../src/server/accounts.ts';
import type { AccountContext, Actor } from '../src/server/context.ts';
import { AppError, type ErrorCode } from '../src/server/errors.ts';
import { execute } from '../src/server/execute.ts';
import { receiveUpload, type StoredFile } from '../src/server/files.ts';
import { readSettings } from '../src/server/settings.ts';

export const NOW = new Date('2026-12-23T18:00:00.000Z');

export interface TestUser {
  id: string;
  email: string;
  name: string;
  clusterId: string;
}

export const sentEmails: { to: string; subject: string; text: string }[] = [];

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

export function contextFor(actor: Actor, now = NOW, vars: Vars = {}): AccountContext {
  return {
    db: env.DB,
    files: env.FILES,
    settings: readSettings({ ...env, ...vars }),
    actor,
    now,
    sendEmail: async (message) => {
      sentEmails.push(message);
    },
  };
}

/** Sends bytes to the link that create_upload returned. */
export function sendFile(
  uploadUrl: string,
  bytes: Uint8Array<ArrayBuffer>,
  options: { now?: Date; vars?: Vars } = {},
): Promise<StoredFile> {
  const token = uploadUrl.split('/').at(-1) ?? '';
  const { actor: _, ...base } = contextFor(
    { userId: '', agentName: null, canWrite: false },
    options.now,
    options.vars,
  );
  return receiveUpload(base, token, new Response(bytes).body);
}

function callAs(actor: Actor, now: Date, vars: Vars): Caller {
  return (operation, input = {}) => execute(contextFor(actor, now, vars), operation, input);
}

export function asPerson(
  user: TestUser,
  options: { now?: Date; vars?: Partial<Cloudflare.Env> } = {},
): Caller {
  return callAs({ userId: user.id, agentName: null, canWrite: true }, options.now ?? NOW, options.vars ?? {});
}

export function asAgent(user: TestUser, options: { canWrite?: boolean; now?: Date } = {}): Caller {
  return callAs(
    { userId: user.id, agentName: 'Claude', canWrite: options.canWrite ?? true },
    options.now ?? NOW,
    {},
  );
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
