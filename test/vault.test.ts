import { describe, expect, it } from 'vitest';
import { z } from 'zod';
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

  it('makes the same new id each time', async () => {
    const id = crypto.randomUUID();
    expect(await vault.ownId(id, 'sam')).toBe(await vault.ownId(id, 'sam'));
  });

  it('makes ids that nobody else gets', async () => {
    const id = crypto.randomUUID();
    const others = [vault.ownId(id, 'ana'), createVault('a different secret, also long').ownId(id, 'sam')];
    expect(await Promise.all(others)).not.toContain(await vault.ownId(id, 'sam'));
  });

  it('makes ids that look like any other', async () => {
    const ids = await Promise.all(Array.from({ length: 50 }, (_, i) => vault.ownId(String(i), 'sam')));
    expect(ids.filter((id) => !z.uuid().safeParse(id).success)).toEqual([]);
  });
});
