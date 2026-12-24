const PURPOSE = 'ypuf vault';
const IV_BYTES = 12;

/** Encrypts what the database must hold but should not be able to read. */
export interface Vault {
  seal(text: string, owner: string): Promise<string>;
  /** Throws if it was sealed for another owner, by another install, or changed since. */
  open(sealed: string, owner: string): Promise<string>;
}

export function createVault(secret: string): Vault {
  let key: Promise<CryptoKey> | undefined;
  const getKey = () => {
    key ??= deriveKey(secret);
    return key;
  };
  const settings = (iv: Uint8Array<ArrayBuffer>, owner: string) => ({
    name: 'AES-GCM',
    iv,
    additionalData: new TextEncoder().encode(owner),
  });
  return {
    async seal(text, owner) {
      const iv = crypto.getRandomValues(new Uint8Array(IV_BYTES));
      const locked = await crypto.subtle.encrypt(
        settings(iv, owner),
        await getKey(),
        new TextEncoder().encode(text),
      );
      return Buffer.concat([iv, new Uint8Array(locked)]).toString('base64');
    },
    async open(sealed, owner) {
      const bytes = new Uint8Array(Buffer.from(sealed, 'base64'));
      const [iv, locked] = [bytes.slice(0, IV_BYTES), bytes.slice(IV_BYTES)];
      return new TextDecoder().decode(
        await crypto.subtle.decrypt(settings(iv, owner), await getKey(), locked),
      );
    },
  };
}

async function deriveKey(secret: string): Promise<CryptoKey> {
  const material = await crypto.subtle.importKey('raw', new TextEncoder().encode(secret), 'HKDF', false, [
    'deriveKey',
  ]);
  return crypto.subtle.deriveKey(
    { name: 'HKDF', hash: 'SHA-256', salt: new Uint8Array(), info: new TextEncoder().encode(PURPOSE) },
    material,
    { name: 'AES-GCM', length: 256 },
    false,
    ['encrypt', 'decrypt'],
  );
}
