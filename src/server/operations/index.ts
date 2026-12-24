import type { Operation } from '../operation.ts';
import { accountOperations } from './account.ts';
import { activityOperations } from './activity.ts';
import { decideApproval, listApprovals } from './approvals.ts';
import { clusterOperations } from './clusters.ts';
import { expenseOperations } from './expenses.ts';
import { fileOperations } from './files.ts';
import { memberOperations } from './members.ts';
import { ownerOperations } from './owners.ts';
import { propertyOperations } from './properties.ts';

const all: Operation[] = [
  ...accountOperations,
  ...clusterOperations,
  ...memberOperations,
  ...ownerOperations,
  ...propertyOperations,
  ...expenseOperations,
  ...fileOperations,
  ...activityOperations,
  listApprovals,
  decideApproval((name) => operations.get(name)),
];

/** Everything ypuf can do. The website and agents both use this list. */
export const operations: ReadonlyMap<string, Operation> = new Map(
  all.map((operation) => [operation.name, operation]),
);
