import { env } from 'cloudflare:workers';
import { beforeEach, describe, expect, it } from 'vitest';
import { createVault } from '../src/server/vault.ts';
import { fromBase64Url, pushKey, sealMessage, signedBy, toBase64Url } from '../src/server/web-push.ts';
import { newPhone } from './phone.ts';
import { asPerson, createUser, NOW } from './support.ts';

/** The example in RFC 8291, section 5. */
const EXAMPLE = {
  text: 'When I grow up, I want to be a watermelon',
  salt: 'DGv6ra1nlYgDCS1FRnbzlw',
  authSecret: 'BTBZMqHH6r4Tts7J_aSIgg',
  publicKey: 'BCVxsr7N_eNgVRqvHtD0zTZsEc6-VV-JvLexhqUzORcxaOzi6-AYWXvTBHm4bjyPjs7Vd8pZGH6SRpkNtoIAiw4',
  ownPrivate: 'yfWPiYE-n46HLnH0KqZOF1fJJU3MYrct3AELtAQ-oRw',
  ownPublic: 'BP4z9KsN6nGRTbVYI_c7VJSPQTBtkgcy27mlmlMoZIIgDll6e3vCYLocInmYWAmS6TlzAC8wEqKK6PBru3jl7A8',
  sealed:
    'DGv6ra1nlYgDCS1FRnbzlwAAEABBBP4z9KsN6nGRTbVYI_c7VJSPQTBtkgcy27mlmlMoZIIgDll6e3vCYLocInmYWAmS6TlzAC8wEqKK6PBru3jl7A_yl95bQpu6cVPTpK4Mqgkf1CXztLVBSt2Ks3oZwbuwXPXLWyouBWLVWGNWQexSgSxsj_Qulcy4a-fN',
};

const P256 = { name: 'ECDH', namedCurve: 'P-256' };

async function exampleKeys(): Promise<CryptoKeyPair> {
  const raw = fromBase64Url(EXAMPLE.ownPublic);
  const [x, y] = [toBase64Url(raw.slice(1, 33)), toBase64Url(raw.slice(33))];
  const jwk = { kty: 'EC', crv: 'P-256', x, y, d: EXAMPLE.ownPrivate };
  return {
    publicKey: await crypto.subtle.importKey('raw', raw, P256, true, []),
    privateKey: await crypto.subtle.importKey('jwk', jwk, P256, false, ['deriveBits']),
  };
}

describe('locking a message', () => {
  it('makes what the standard says for its example', async () => {
    // #when
    const sealed = await sealMessage(EXAMPLE.text, EXAMPLE, {
      salt: fromBase64Url(EXAMPLE.salt),
      keys: await exampleKeys(),
    });

    // #then
    expect(toBase64Url(sealed)).toBe(EXAMPLE.sealed);
  });

  it('never locks the same words the same way twice', async () => {
    const [one, two] = await Promise.all([
      sealMessage(EXAMPLE.text, EXAMPLE),
      sealMessage(EXAMPLE.text, EXAMPLE),
    ]);
    expect(toBase64Url(one)).not.toBe(toBase64Url(two));
  });
});

describe('the key of this ypuf', () => {
  const vault = createVault('a test secret that is long enough');
  const base = { db: env.DB, vault, now: NOW };
  beforeEach(() => env.DB.prepare('DELETE FROM push_key').run());

  it('stays the same, also when two people ask for the first time at once', async () => {
    const [one, two] = await Promise.all([pushKey(base), pushKey(base)]);
    const later = await pushKey(base);
    expect([two.publicKey, later.publicKey]).toEqual([one.publicKey, one.publicKey]);
  });

  it('is nowhere in the database in a form that anybody could use', async () => {
    await pushKey(base);
    const row = await env.DB.prepare('SELECT * FROM push_key').first();
    expect(JSON.stringify(row)).not.toContain('"d"');
  });

  it('starts over when the secret of this ypuf changed, because nobody can open the old one', async () => {
    // #given
    const sam = await createUser();
    await asPerson(sam)('turn_on_notifications', (await newPhone()).input);
    const before = await pushKey({ ...base, vault: createVault(env.BETTER_AUTH_SECRET) });

    // #when
    const after = await pushKey(base);

    // #then
    const phones = await env.DB.prepare('SELECT count(*) AS count FROM phones').first('count');
    expect(after.publicKey).not.toBe(before.publicKey);
    expect([(await pushKey(base)).publicKey, phones]).toEqual([after.publicKey, 0]);
  });

  it('signs who it is, for one company and less than a day', async () => {
    // #given
    const key = await pushKey(base);

    // #when
    const signed = await signedBy(key, {
      endpoint: 'https://web.push.apple.com/abc?d=e',
      appUrl: 'https://rentals.example.com',
      now: NOW,
    });

    // #then
    const [, token = '', shown] = /^vapid t=([\w.-]+), k=([\w-]+)$/.exec(signed) ?? [];
    const [head = '', claims = '', signature = ''] = token.split('.');
    const read = (part: string) => JSON.parse(new TextDecoder().decode(fromBase64Url(part)));
    expect([shown, read(head)]).toEqual([key.publicKey, { typ: 'JWT', alg: 'ES256' }]);
    expect(read(claims)).toEqual({
      aud: 'https://web.push.apple.com',
      exp: NOW.getTime() / 1000 + 12 * 60 * 60,
      sub: 'https://rentals.example.com',
    });
    const verifying = await crypto.subtle.importKey(
      'raw',
      fromBase64Url(key.publicKey),
      { name: 'ECDSA', namedCurve: 'P-256' },
      false,
      ['verify'],
    );
    const isReal = await crypto.subtle.verify(
      { name: 'ECDSA', hash: 'SHA-256' },
      verifying,
      fromBase64Url(signature),
      new TextEncoder().encode(`${head}.${claims}`),
    );
    expect(isReal).toBe(true);
  });
});
