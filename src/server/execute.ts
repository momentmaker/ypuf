import type { AccountContext } from './context.ts';
import { AppError } from './errors.ts';
import { operations } from './operations/index.ts';
import { runOperation } from './run.ts';

export async function execute(ctx: AccountContext, name: string, input: unknown): Promise<unknown> {
  const operation = operations.get(name);
  if (!operation) throw new AppError('not_found', `There is no operation called ${JSON.stringify(name)}.`);
  return runOperation(ctx, operation, input);
}
