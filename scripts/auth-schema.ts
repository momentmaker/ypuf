import { DatabaseSync } from 'node:sqlite';
import { getMigrations } from 'better-auth/db/migration';
import { createAuth } from '../src/server/auth.ts';

const auth = createAuth({
  database: new DatabaseSync(':memory:'),
  appUrl: 'http://localhost:8787',
  secret: 'only-used-to-print-the-schema-never-to-sign',
  sendSignInCode: async () => {},
  onUserCreated: async () => {},
  isDemo: true,
});

const { compileMigrations } = await getMigrations(auth.options);
console.log(await compileMigrations());
