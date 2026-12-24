const PURPOSE = 'ypuf vault';
const ID_PURPOSE = 'ypuf ids';
const IV_BYTES = 12;

/** Encrypts what the database must hold but should not be able to read. */
export interface Vault {
  seal(text: string, owner: string): Promise<string>;
  /** Throws if it was sealed for another owner, by another install, or changed since. */
  open(sealed: string, owner: string): Promise<string>;
  /** Another id for the same thing. It's always the same one for this owner, and nobody else can work it out. */
  ownId(id: string, owner: string): Promise<string>;
}

export function createVault(secret: string): Vault {
  let key: Promise<CryptoKey> | undefined;
  const getKey = () => {
    key ??= deriveKey(secret, PURPOSE, { name: 'AES-GCM', length: 256 }, ['encrypt', 'decrypt']);
    return key;
  };
  let idKey: Promise<CryptoKey> | undefined;
  const getIdKey = () => {
    idKey ??= deriveKey(secret, ID_PURPOSE, { name: 'HMAC', hash: 'SHA-256', length: 256 }, ['sign']);
    return idKey;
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
    async ownId(id, owner) {
      const text = new TextEncoder().encode(JSON.stringify([owner, id]));
      return toUuid(new Uint8Array(await crypto.subtle.sign('HMAC', await getIdKey(), text)));
    },
  };
}

/** Version 8 is for ids that someone made their own way. */
function toUuid(bytes: Uint8Array): string {
  const hex = Buffer.from(bytes.slice(0, 16)).toString('hex');
  const variant = ((Number.parseInt(hex.slice(16, 17), 16) & 0x3) | 0x8).toString(16);
  return [
    hex.slice(0, 8),
    hex.slice(8, 12),
    `8${hex.slice(13, 16)}`,
    variant + hex.slice(17, 20),
    hex.slice(20),
  ].join('-');
}

async function deriveKey(
  secret: string,
  purpose: string,
  algorithm: SubtleCryptoDeriveKeyAlgorithm | SubtleCryptoImportKeyAlgorithm,
  uses: string[],
): Promise<CryptoKey> {
  const material = await crypto.subtle.importKey('raw', new TextEncoder().encode(secret), 'HKDF', false, [
    'deriveKey',
  ]);
  return crypto.subtle.deriveKey(
    { name: 'HKDF', hash: 'SHA-256', salt: new Uint8Array(), info: new TextEncoder().encode(purpose) },
    material,
    algorithm,
    false,
    uses,
  );
}
