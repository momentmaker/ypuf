import { join } from 'node:path';
import { d1, hasCounties, type Where } from './database.ts';

export function applyMigrations(where: Where): void {
  console.log(d1(['migrations', 'apply'], [], where));
  if (hasCounties(where)) {
    const folder = join('counties', 'migrations');
    console.log(d1(['migrations', 'apply'], ['--dir', folder], where, 'counties'));
  }
}
