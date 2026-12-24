import { env } from 'cloudflare:workers';
import { describe, expect, it } from 'vitest';
import { asAgent, asPerson, createUser, errorCode } from './support.ts';

describe('the language of an account', () => {
  it('is unknown until somebody says', async () => {
    const call = asPerson(await createUser());
    expect(await call('get_account')).toMatchObject({ language: null });
  });

  it('stays the way it was set last', async () => {
    // #given
    const call = asPerson(await createUser());
    await call('set_language', { language: 'zh' });
    // #when
    await call('set_language', { language: 'en' });
    // #then
    expect(await call('get_account')).toMatchObject({ language: 'en' });
  });

  it('can be set by an AI, too', async () => {
    // #given
    const sam = await createUser();
    // #when
    await asAgent(sam)('set_language', { language: 'zh' });
    // #then
    expect(await asPerson(sam)('get_account')).toMatchObject({ language: 'zh' });
  });

  it('is only one that ypuf speaks', async () => {
    const call = asPerson(await createUser());
    expect(await errorCode(call('set_language', { language: 'xx' }))).toBe('invalid_input');
  });

  it('goes away with the account', async () => {
    // #given
    const sam = await createUser();
    await asPerson(sam)('set_language', { language: 'zh' });
    // #when
    await env.DB.prepare('DELETE FROM "user" WHERE id = ?').bind(sam.id).run();
    // #then
    const left = env.DB.prepare('SELECT language FROM account_languages WHERE user_id = ?').bind(sam.id);
    expect(await left.first()).toBeNull();
  });
});
