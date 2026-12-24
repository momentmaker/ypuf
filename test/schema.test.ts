import { env } from 'cloudflare:workers';
import { getMigrations } from 'better-auth/db/migration';
import { expect, it } from 'vitest';
import { createAuth } from '../src/server/auth.ts';

it('has every table and column the sign-in library expects', async () => {
  const auth = createAuth({
    database: env.DB,
    appUrl: env.APP_URL,
    secret: env.BETTER_AUTH_SECRET,
    sendSignInCode: async () => {},
    onUserCreated: async () => {},
    isDemo: true,
  });
  const { toBeCreated, toBeAdded } = await getMigrations(auth.options);
  expect({ toBeCreated, toBeAdded }).toEqual({ toBeCreated: [], toBeAdded: [] });
});
