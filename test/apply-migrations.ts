import { applyD1Migrations } from 'cloudflare:test';
import { env } from 'cloudflare:workers';

await applyD1Migrations(env.DB, env.TEST_MIGRATIONS);
if (env.COUNTIES) await applyD1Migrations(env.COUNTIES, env.TEST_COUNTY_MIGRATIONS);
