import type { AgentLogin } from '../shared/agent-login.ts';
import { type AccountContext, type Actor, NOT_AGENTS } from './context.ts';
import { AppError } from './errors.ts';
import { hashToken } from './files.ts';

type Base = Pick<AccountContext, 'db' | 'now'>;

const MAX_AGENT_NAME_LENGTH = 60;
const KEY = /^ypuf_[\w-]+$/;
const COOKIE = 'ypuf_agent';
const COOKIE_SECONDS = 30 * 24 * 60 * 60;

/** What an AI is called, made safe to show. It can't pass for one of ypuf's own names in the log. */
export function agentNameFrom(given: string | null | undefined): string {
  const name = (given ?? '')
    .replace(/\p{Cc}/gu, ' ')
    .trim()
    .slice(0, MAX_AGENT_NAME_LENGTH);
  const isTaken = NOT_AGENTS.some((ours) => ours.toLowerCase() === name.toLowerCase());
  return name === '' || isTaken ? 'An agent' : name;
}

/** Only a fingerprint of the key is kept, so this is the one time anyone can see it. */
export async function newAgentLogin(
  { db, now }: Base,
  given: { userId: string; name: string; canWrite: boolean },
): Promise<{ login: AgentLogin; statement: D1PreparedStatement }> {
  const key = `ypuf_${Buffer.from(crypto.getRandomValues(new Uint8Array(32))).toString('base64url')}`;
  const login = { id: crypto.randomUUID(), name: agentNameFrom(given.name), key };
  const statement = db
    .prepare(
      `INSERT INTO agent_keys (id, key_hash, user_id, name, can_write, created_at) VALUES (?, ?, ?, ?, ?, ?)`,
    )
    .bind(
      login.id,
      await hashToken(key),
      given.userId,
      login.name,
      Number(given.canWrite),
      now.toISOString(),
    );
  return { login, statement };
}

/** Programs send a key as a bearer token, or as the password of a login. The name in a login doesn't matter. */
function keyIn(headers: Headers): string | null {
  const [scheme = '', value = ''] = (headers.get('authorization') ?? '').split(/\s+/);
  const key =
    scheme.toLowerCase() === 'basic'
      ? Buffer.from(value, 'base64').toString().split(':').slice(1).join(':')
      : value;
  return KEY.test(key) ? key : null;
}

export const hasAgentKey = (headers: Headers): boolean => keyIn(headers) !== null;

/** Who the key acts for. A key that was disconnected is nobody's. */
async function agentOf({ db, now }: Base, key: string | null): Promise<Actor> {
  const row =
    key === null
      ? null
      : await db
          .prepare(
            `UPDATE agent_keys SET first_used_at = COALESCE(first_used_at, ?) WHERE key_hash = ?
             RETURNING user_id AS userId, name AS agentName, can_write AS canWrite`,
          )
          .bind(now.toISOString(), await hashToken(key))
          .first<{ userId: string; agentName: string; canWrite: number }>();
  if (!row) {
    throw new AppError(
      'unauthenticated',
      'This login doesn’t work here. Your person may have disconnected you.',
    );
  }
  return { ...row, canWrite: row.canWrite === 1 };
}

export const agentWithKey = (base: Base, headers: Headers): Promise<Actor> => agentOf(base, keyIn(headers));

/** For an AI in a browser. The cookie only opens the page for AIs, and scripts can't read it. */
export async function signInAgent(base: Base, password: string): Promise<string> {
  const key = password.trim();
  await agentOf(base, KEY.test(key) ? key : null);
  return `${COOKIE}=${key}; Path=/agent; Max-Age=${COOKIE_SECONDS}; HttpOnly; Secure; SameSite=Strict`;
}

export const SIGNED_OUT_COOKIE = `${COOKIE}=; Path=/agent; Max-Age=0; HttpOnly; Secure; SameSite=Strict`;

export async function agentWithCookie(base: Base, headers: Headers): Promise<Actor | null> {
  const key = new RegExp(`(?:^|;\\s*)${COOKIE}=(ypuf_[\\w-]+)`).exec(headers.get('cookie') ?? '')?.[1];
  if (!key) return null;
  try {
    return await agentOf(base, key);
  } catch (error) {
    if (error instanceof AppError) return null;
    throw error;
  }
}
