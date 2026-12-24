import { describe, expect, it } from 'vitest';
import { createVault } from '../src/server/vault.ts';

const vault = createVault('a secret that is long enough');

describe('the vault', () => {
  it('opens what it sealed', async () => {
    expect(await vault.open(await vault.seal('my key', 'sam'), 'sam')).toBe('my key');
  });

  it('does not show what it holds', async () => {
    const sealed = await vault.seal('my key', 'sam');
    expect(Buffer.from(sealed, 'base64').toString('latin1')).not.toContain('my key');
  });

  it('never seals the same thing the same way twice', async () => {
    expect(await vault.seal('my key', 'sam')).not.toBe(await vault.seal('my key', 'sam'));
  });

  it.each([
    ['someone else', async () => vault.open(await vault.seal('my key', 'sam'), 'ana')],
    [
      'another install',
      async () => createVault('a different secret, also long').open(await vault.seal('my key', 'sam'), 'sam'),
    ],
    [
      'anyone after it was changed',
      async () => vault.open(`AAAA${(await vault.seal('my key', 'sam')).slice(4)}`, 'sam'),
    ],
  ])('stays shut for %s', async (_who, attempt) => {
    await expect(attempt()).rejects.toThrow();
  });
});
