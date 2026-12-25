import type { z } from 'zod';
import type { Role } from '../shared/roles.ts';
import type { AccountContext, ClusterContext } from './context.ts';
import type { AppError } from './errors.ts';

/**
 * read: anyone with the role.
 * write: people, and agents allowed to make changes.
 * approval: runs at once for a person; from an agent it waits until a person approves it.
 * person: never available to agents.
 */
export type Access = 'read' | 'write' | 'approval' | 'person';

export interface Change<Result> {
  /**
   * Applied together with the activity log entry, or not at all.
   * If the first statement changes no rows, nothing is logged and `refused` is thrown,
   * so later statements must depend on what the first one wrote.
   */
  statements: [D1PreparedStatement, ...D1PreparedStatement[]];
  refused: AppError;
  /** What the activity log and approval request say. Null when the change is not worth a log entry. */
  summary: string | null;
  targetId: string;
  before?: unknown;
  /** Where to log it, when that is not the cluster the operation ran in. Null logs to the account. */
  logClusterId?: string | null;
  /** Before anything is written, such as storing the bytes of a file that a row will point to. */
  beforehand?: () => Promise<void>;
  /** Takes `beforehand` back when the change didn't happen. */
  otherwise?: () => Promise<void>;
  afterwards?: () => Promise<void>;
  result: Result;
}

export type Prepared = { result: unknown } | { change: Change<unknown> };

/** Says which of the owner's house rules lets an agent do this without asking. Null when it has to ask. */
export type HouseRule<Input> = (ctx: ClusterContext, input: Input) => Promise<string | null>;

interface OperationBase {
  name: string;
  description: string;
  input: z.ZodObject;
  access: Access;
}

export interface AccountOperation extends OperationBase {
  scope: 'account';
  prepare: (ctx: AccountContext, input: unknown) => Promise<Prepared>;
}

export interface ClusterOperation extends OperationBase {
  scope: 'cluster';
  role: Role;
  findCluster: (db: D1Database, input: unknown) => Promise<string | null>;
  prepare: (ctx: ClusterContext, input: unknown) => Promise<Prepared>;
  /** Only for operations that need approval, and whose result is an object. */
  houseRule?: HouseRule<unknown>;
}

export type Operation = AccountOperation | ClusterOperation;

interface Definition<Input extends z.ZodObject> {
  name: string;
  description: string;
  input: Input;
}

interface ClusterDefinition<Input extends z.ZodObject> extends Definition<Input> {
  role: Role;
  findCluster: (db: D1Database, input: z.infer<Input>) => Promise<string | null>;
}

export function accountRead<Input extends z.ZodObject>(
  definition: Definition<Input> & {
    /** Leave out for a read that agents may do, too. */
    access?: 'person';
    read: (ctx: AccountContext, input: z.infer<Input>) => Promise<unknown>;
  },
): AccountOperation {
  const { read, access = 'read', ...rest } = definition;
  return {
    ...rest,
    access,
    scope: 'account',
    prepare: async (ctx, input) => ({ result: await read(ctx, input as z.infer<Input>) }),
  };
}

export function accountChange<Input extends z.ZodObject>(
  definition: Definition<Input> & {
    access: 'write' | 'person';
    change: (ctx: AccountContext, input: z.infer<Input>) => Promise<Change<unknown>>;
  },
): AccountOperation {
  const { change, ...rest } = definition;
  return {
    ...rest,
    scope: 'account',
    prepare: async (ctx, input) => ({ change: await change(ctx, input as z.infer<Input>) }),
  };
}

export function clusterRead<Input extends z.ZodObject>(
  definition: ClusterDefinition<Input> & {
    access?: 'person';
    read: (ctx: ClusterContext, input: z.infer<Input>) => Promise<unknown>;
  },
): ClusterOperation {
  const { read, findCluster, access = 'read', ...rest } = definition;
  return {
    ...rest,
    access,
    scope: 'cluster',
    findCluster: (db, input) => findCluster(db, input as z.infer<Input>),
    prepare: async (ctx, input) => ({ result: await read(ctx, input as z.infer<Input>) }),
  };
}

export function clusterChange<Input extends z.ZodObject>(
  definition: ClusterDefinition<Input> & {
    access: Exclude<Access, 'read'>;
    change: (ctx: ClusterContext, input: z.infer<Input>) => Promise<Change<unknown>>;
    houseRule?: HouseRule<z.infer<Input>>;
  },
): ClusterOperation {
  const { change, findCluster, houseRule, ...rest } = definition;
  return {
    ...rest,
    ...(houseRule && { houseRule: (ctx, input) => houseRule(ctx, input as z.infer<Input>) }),
    scope: 'cluster',
    findCluster: (db, input) => findCluster(db, input as z.infer<Input>),
    prepare: async (ctx, input) => ({ change: await change(ctx, input as z.infer<Input>) }),
  };
}
