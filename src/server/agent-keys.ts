import { z } from 'zod';
import { AGENT_CODE_MINUTES } from '../shared/agent-codes.ts';
import { type AccountContext, type Actor, NOT_AGENTS } from './context.ts';
import { AppError } from './errors.ts';
import { hashToken } from './files.ts';

type Base = Omit<AccountContext, 'actor'>;

const MAX_AGENT_NAME_LENGTH = 60;
const KEY_PREFIX = 'ypuf_';
/** Without the letters and numbers that people mix up. */
const CODE_LETTERS = 'ABCDEFGHJKMNPQRSTVWXYZ23456789';
const HALF = 5;

/** What an AI calls itself, made safe to show. It can't pass for one of ypuf's own names in the log. */
export function agentNameFrom(given: string | null | undefined): string {
  const name = (given ?? '')
    .replace(/\p{Cc}/gu, ' ')
    .trim()
    .slice(0, MAX_AGENT_NAME_LENGTH);
  const isTaken = NOT_AGENTS.some((ours) => ours.toLowerCase() === name.toLowerCase());
  return name === '' || isTaken ? 'An agent' : name;
}

/** Bytes that don't divide evenly are drawn again, so every letter is as likely as the others. */
function randomLetters(count: number): string {
  const fair = 256 - (256 % CODE_LETTERS.length);
  let letters = '';
  while (letters.length < count) {
    const [byte = 255] = crypto.getRandomValues(new Uint8Array(1));
    if (byte < fair) letters += CODE_LETTERS[byte % CODE_LETTERS.length];
  }
  return letters;
}

const plain = (code: string) => code.toUpperCase().replace(/[^A-Z0-9]/g, '');

/** Such as "K7QXM-4M2PD". There is one at a time, and the last one stops working. */
export async function newAgentCode(
  { db, now }: Pick<Base, 'db' | 'now'>,
  { userId, canWrite }: { userId: string; canWrite: boolean },
): Promise<{ code: string; expiresAt: string; statement: D1PreparedStatement }> {
  const code = `${randomLetters(HALF)}-${randomLetters(HALF)}`;
  const expiresAt = new Date(now.getTime() + AGENT_CODE_MINUTES * 60_000).toISOString();
  const statement = db
    .prepare(
      `INSERT INTO agent_codes (code_hash, user_id, can_write, expires_at) VALUES (?1, ?2, ?3, ?4)
       ON CONFLICT (user_id) DO UPDATE SET code_hash = ?1, can_write = ?3, expires_at = ?4`,
    )
    .bind(await hashToken(plain(code)), userId, Number(canWrite), expiresAt);
  return { code, expiresAt, statement };
}

const Pairing = z.object({ code: z.string().max(40), name: z.string().max(500).optional() });

export interface Paired {
  key: string;
  name: string;
  canWrite: boolean;
}

/** Trades a code for a key. The code is gone in the same step, so two AIs can't both get in with it. */
export async function pairAgent({ db, now }: Base, input: unknown): Promise<Paired> {
  const parsed = Pairing.safeParse(input);
  if (!parsed.success) throw new AppError('invalid_input', 'Send {"code": "…", "name": "…"}.');
  const codeHash = await hashToken(plain(parsed.data.code));
  const name = agentNameFrom(parsed.data.name);
  const key = KEY_PREFIX + Buffer.from(crypto.getRandomValues(new Uint8Array(32))).toString('base64url');
  const [id, keyHash, at] = [crypto.randomUUID(), await hashToken(key), now.toISOString()];
  const [added] = await db.batch<{ canWrite: number }>([
    db
      .prepare(
        `INSERT INTO agent_keys (id, key_hash, user_id, name, can_write, created_at)
         SELECT ?1, ?2, user_id, ?3, can_write, ?4 FROM agent_codes WHERE code_hash = ?5 AND expires_at > ?4
         RETURNING can_write AS canWrite`,
      )
      .bind(id, keyHash, name, at, codeHash),
    db
      .prepare(
        `INSERT INTO activity_log (id, user_id, agent_name, operation, summary, target_id, created_at)
         SELECT ?1, user_id, name, 'connect_agent', 'Connect ' || name, id, ?2 FROM agent_keys WHERE id = ?3`,
      )
      .bind(crypto.randomUUID(), at, id),
    db.prepare('DELETE FROM agent_codes WHERE code_hash = ?').bind(codeHash),
  ]);
  const [row] = added?.results ?? [];
  if (!row) {
    throw new AppError('not_found', 'This code was used, or it ran out. Ask your person for a new one.');
  }
  return { key, name, canWrite: row.canWrite === 1 };
}

const keyIn = (headers: Headers): string | null =>
  /^Bearer\s+(ypuf_[\w-]+)$/i.exec(headers.get('authorization') ?? '')?.[1] ?? null;

export const hasAgentKey = (headers: Headers): boolean => keyIn(headers) !== null;

/** Who the key acts for. A key that was disconnected is nobody's. */
export async function agentWithKey(db: D1Database, headers: Headers): Promise<Actor> {
  const key = keyIn(headers);
  const row =
    key === null
      ? null
      : await db
          .prepare(
            'SELECT user_id AS userId, name AS agentName, can_write AS canWrite FROM agent_keys WHERE key_hash = ?',
          )
          .bind(await hashToken(key))
          .first<{ userId: string; agentName: string; canWrite: number }>();
  if (!row) {
    throw new AppError(
      'unauthenticated',
      'This key doesn’t work here. Your person may have disconnected you.',
    );
  }
  return { ...row, canWrite: row.canWrite === 1 };
}
