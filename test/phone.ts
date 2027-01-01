import { toBase64Url } from '../src/server/web-push.ts';

const P256 = { name: 'ECDH', namedCurve: 'P-256' };
const HEADER_BYTES = 86;

async function expand(secret: Uint8Array, salt: Uint8Array, info: Uint8Array, bytes: number) {
  const key = await crypto.subtle.importKey('raw', secret, 'HKDF', false, ['deriveBits']);
  return new Uint8Array(
    await crypto.subtle.deriveBits({ name: 'HKDF', hash: 'SHA-256', salt, info }, key, bytes * 8),
  );
}

const ascii = (text: string) => new TextEncoder().encode(text);

/** A browser with notifications on. It opens messages by itself, without any of the code that locked them. */
export async function newPhone(host = 'web.push.apple.com') {
  const keys = (await crypto.subtle.generateKey(P256, true, ['deriveBits'])) as CryptoKeyPair;
  const own = new Uint8Array((await crypto.subtle.exportKey('raw', keys.publicKey)) as ArrayBuffer);
  const secret = crypto.getRandomValues(new Uint8Array(16));
  const endpoint = `https://${host}/${crypto.randomUUID()}`;

  async function open(request: Request): Promise<unknown> {
    const sealed = new Uint8Array(await request.clone().arrayBuffer());
    const [salt, theirs] = [sealed.slice(0, 16), sealed.slice(21, HEADER_BYTES)];
    const theirKey = await crypto.subtle.importKey('raw', theirs, P256, false, []);
    const how = { name: 'ECDH', public: theirKey } as unknown as SubtleCryptoDeriveKeyAlgorithm;
    const shared = new Uint8Array(await crypto.subtle.deriveBits(how, keys.privateKey, 256));
    const ikm = await expand(shared, secret, Buffer.concat([ascii('WebPush: info\0'), own, theirs]), 32);
    const key = await expand(ikm, salt, ascii('Content-Encoding: aes128gcm\0'), 16);
    const iv = await expand(ikm, salt, ascii('Content-Encoding: nonce\0'), 12);
    const aes = await crypto.subtle.importKey('raw', key, 'AES-GCM', false, ['decrypt']);
    const padded = new Uint8Array(
      await crypto.subtle.decrypt({ name: 'AES-GCM', iv }, aes, sealed.slice(HEADER_BYTES)),
    );
    if (padded.at(-1) !== 2) throw new Error('The message does not end the way it should');
    return JSON.parse(new TextDecoder().decode(padded.slice(0, -1)));
  }

  return {
    endpoint,
    input: {
      endpoint,
      publicKey: toBase64Url(own),
      authSecret: toBase64Url(secret),
      timeZone: 'America/Chicago',
    },
    /** What it got so far, out of everything that went out. */
    messages: (sent: Request[]) =>
      // biome-ignore lint/suspicious/noExplicitAny: tests read the message as the browser does
      Promise.all(sent.filter(({ url }) => url === endpoint).map((one) => open(one) as Promise<any>)),
  };
}

export type Phone = Awaited<ReturnType<typeof newPhone>>;
