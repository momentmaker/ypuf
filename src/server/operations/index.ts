import type { Operation } from '../operation.ts';
import { accountOperations } from './account.ts';
import { activityOperations } from './activity.ts';
import { decideApproval, getApproval, listApprovals } from './approvals.ts';
import { backupOperations } from './backups.ts';
import { billOperations } from './bills.ts';
import { clusterOperations } from './clusters.ts';
import { draftOperations } from './drafts.ts';
import { expenseNameOperations } from './expense-names.ts';
import { expenseOperations } from './expenses.ts';
import { fileOperations } from './files.ts';
import { homeOperation } from './home.ts';
import { memberOperations } from './members.ts';
import { ownerOperations } from './owners.ts';
import { paymentOperations } from './payments.ts';
import { propertyOperations } from './properties.ts';
import { taxTimeOperations } from './tax-time.ts';
import { unitOperations } from './units.ts';

const all: Operation[] = [
  ...accountOperations,
  homeOperation,
  ...backupOperations,
  ...clusterOperations,
  ...memberOperations,
  ...ownerOperations,
  ...propertyOperations,
  ...unitOperations,
  ...expenseOperations,
  ...paymentOperations,
  ...expenseNameOperations,
  ...taxTimeOperations,
  ...billOperations,
  ...fileOperations,
  ...draftOperations,
  ...activityOperations,
  listApprovals,
  getApproval,
  decideApproval((name) => operations.get(name)),
];

/** Everything ypuf can do. The website and agents both use this list. */
export const operations: ReadonlyMap<string, Operation> = new Map(
  all.map((operation) => [operation.name, operation]),
);
