import type { AccountContext } from './context.ts';

const P256 = 'P-256';
const KEY_OWNER = 'push key';
const SALT_BYTES = 16;
/** Everything fits into one record, so this only has to be more than that. */
const RECORD_BYTES = 4096;
/** The mark at the end of the last record. */
const LAST_RECORD = 2;
/** The companies behind browsers refuse more than 24. */
const HOURS_SIGNED = 12;

type Bytes = Uint8Array<ArrayBuffer>;

export const toBase64Url = (bytes: Uint8Array): string => Buffer.from(bytes).toString('base64url');
export const fromBase64Url = (text: string): Bytes => new Uint8Array(Buffer.from(text, 'base64url'));

const ascii = (text: string): Bytes => new TextEncoder().encode(text);

async function expand(secret: Bytes, salt: Bytes, info: Bytes, bytes: number): Promise<Bytes> {
  const key = await crypto.subtle.importKey('raw', secret, 'HKDF', false, ['deriveBits']);
  return new Uint8Array(
    await crypto.subtle.deriveBits({ name: 'HKDF', hash: 'SHA-256', salt, info }, key, bytes * 8),
  );
}

const rawOf = async (key: CryptoKey): Promise<Bytes> =>
  new Uint8Array((await crypto.subtle.exportKey('raw', key)) as ArrayBuffer);

const join = (...parts: Uint8Array[]): Bytes => new Uint8Array(Buffer.concat(parts));

/** What a browser says about itself, in base64url. */
export interface Lock {
  publicKey: string;
  authSecret: string;
}

interface Chance {
  salt: Bytes;
  keys: CryptoKeyPair;
}

const newChance = async (): Promise<Chance> => ({
  salt: crypto.getRandomValues(new Uint8Array(SALT_BYTES)),
  keys: (await crypto.subtle.generateKey({ name: 'ECDH', namedCurve: P256 }, true, [
    'deriveBits',
  ])) as CryptoKeyPair,
});

/** Locks a message so that only that browser can read it, and nobody on the way there (RFC 8291). */
export async function sealMessage(
  text: string,
  { publicKey, authSecret }: Lock,
  chance?: Chance,
): Promise<Bytes> {
  const { salt, keys } = chance ?? (await newChance());
  const theirs = fromBase64Url(publicKey);
  const own = await rawOf(keys.publicKey);
  const theirKey = await crypto.subtle.importKey(
    'raw',
    theirs,
    { name: 'ECDH', namedCurve: P256 },
    false,
    [],
  );
  // The types of Workers call it $public, and the server itself doesn't.
  const how = { name: 'ECDH', public: theirKey } as unknown as SubtleCryptoDeriveKeyAlgorithm;
  const shared = new Uint8Array(await crypto.subtle.deriveBits(how, keys.privateKey, 256));
  const secret = await expand(
    shared,
    fromBase64Url(authSecret),
    join(ascii('WebPush: info\0'), theirs, own),
    32,
  );
  const [key, iv] = await Promise.all([
    expand(secret, salt, ascii('Content-Encoding: aes128gcm\0'), 16),
    expand(secret, salt, ascii('Content-Encoding: nonce\0'), 12),
  ]);
  const aes = await crypto.subtle.importKey('raw', key, 'AES-GCM', false, ['encrypt']);
  const locked = await crypto.subtle.encrypt(
    { name: 'AES-GCM', iv },
    aes,
    join(new TextEncoder().encode(text), new Uint8Array([LAST_RECORD])),
  );
  const size = new Uint8Array(4);
  new DataView(size.buffer).setUint32(0, RECORD_BYTES);
  return join(salt, size, new Uint8Array([own.length]), own, new Uint8Array(locked));
}

export interface PushKey {
  /** What browsers want to see before they let ypuf write to them. */
  publicKey: string;
  privateKey: CryptoKey;
}

interface KeyRow {
  publicKey: string;
  sealed: string;
}

const SIGNING = { name: 'ECDSA', namedCurve: P256 };

/**
 * Makes the key the first time. Whoever comes second at that moment gets the one of whoever was first. When the secret
 * of this ypuf changed, nobody can open the old key, and the browsers that trust it have to be asked again.
 */
export async function pushKey(base: Pick<AccountContext, 'db' | 'vault' | 'now'>): Promise<PushKey> {
  const { db, vault } = base;
  const find = () =>
    db
      .prepare('SELECT public_key AS publicKey, sealed_private_key AS sealed FROM push_key WHERE id = 1')
      .first<KeyRow>();
  const open = async (row: KeyRow | null) => {
    const secret = row && (await vault.open(row.sealed, KEY_OWNER).catch(() => null));
    if (!row || !secret) return null;
    const jwk = JSON.parse(secret) as JsonWebKey;
    const privateKey = await crypto.subtle.importKey('jwk', jwk, SIGNING, false, ['sign']);
    return { publicKey: row.publicKey, privateKey };
  };
  const kept = await find();
  const key = await open(kept);
  if (key) return key;
  await makeKey(base, kept);
  const made = await open(await find());
  if (!made) throw new Error('The key for notifications is gone right after it was made');
  return made;
}

async function makeKey(
  { db, vault, now }: Pick<AccountContext, 'db' | 'vault' | 'now'>,
  old: KeyRow | null,
): Promise<void> {
  const made = (await crypto.subtle.generateKey(SIGNING, true, ['sign', 'verify'])) as CryptoKeyPair;
  const secret = JSON.stringify(await crypto.subtle.exportKey('jwk', made.privateKey));
  await db.batch([
    db
      .prepare(
        `INSERT INTO push_key (id, public_key, sealed_private_key, created_at) VALUES (1, ?1, ?2, ?3)
         ON CONFLICT (id) DO UPDATE SET public_key = ?1, sealed_private_key = ?2, created_at = ?3
         WHERE sealed_private_key = ?4`,
      )
      .bind(
        toBase64Url(await rawOf(made.publicKey)),
        await vault.seal(secret, KEY_OWNER),
        now.toISOString(),
        old?.sealed ?? '',
      ),
    db.prepare('DELETE FROM phones WHERE changes() > 0'),
  ]);
}

/** The header that says which ypuf a message is from (RFC 8292). */
export async function signedBy(
  { publicKey, privateKey }: PushKey,
  { endpoint, appUrl, now }: { endpoint: string; appUrl: string; now: Date },
): Promise<string> {
  const part = (value: object) => toBase64Url(new TextEncoder().encode(JSON.stringify(value)));
  const claims = {
    aud: new URL(endpoint).origin,
    exp: Math.floor(now.getTime() / 1000) + HOURS_SIGNED * 60 * 60,
    sub: appUrl,
  };
  const words = `${part({ typ: 'JWT', alg: 'ES256' })}.${part(claims)}`;
  const signature = await crypto.subtle.sign({ name: 'ECDSA', hash: 'SHA-256' }, privateKey, ascii(words));
  return `vapid t=${words}.${toBase64Url(new Uint8Array(signature))}, k=${publicKey}`;
}
