import type { Operation } from '../operation.ts';
import { accountOperations } from './account.ts';
import { activityOperations } from './activity.ts';
import { aiChangeOperations } from './ai-changes.ts';
import { applicationOperations } from './applications.ts';
import { decideApproval, getApproval, listApprovals } from './approvals.ts';
import { backupOperations } from './backups.ts';
import { bankOperations } from './bank.ts';
import { billOperations } from './bills.ts';
import { clusterOperations } from './clusters.ts';
import { compareBillsOperation } from './compare-bills.ts';
import { conditionOperations } from './condition.ts';
import { draftOperations } from './drafts.ts';
import { earningsOperation } from './earnings.ts';
import { equipmentOperations } from './equipment.ts';
import { expenseNameOperations } from './expense-names.ts';
import { expenseOperations } from './expenses.ts';
import { fileOperations } from './files.ts';
import { habitOperations } from './habits.ts';
import { homeOperation, putOffOperation } from './home.ts';
import { houseRuleOperations } from './house-rules.ts';
import { inboxOperations } from './inboxes.ts';
import { leaseOperations } from './leases.ts';
import { listingOperations } from './listings.ts';
import { memberOperations } from './members.ts';
import { messageOperations } from './messages.ts';
import { moveInOperations } from './move-in.ts';
import { newRentOperations } from './new-rent.ts';
import { noticeOperations } from './notices.ts';
import { ownPaperOperations } from './own-papers.ts';
import { ownerOperations } from './owners.ts';
import { paperOperations } from './papers.ts';
import { paymentOperations } from './payments.ts';
import { phoneOperations } from './phones.ts';
import { priceOperations } from './prices.ts';
import { proofOperations } from './proof.ts';
import { propertyOperations } from './properties.ts';
import { receiptReadingOperations } from './receipt-reading.ts';
import { rentOperations } from './rent.ts';
import { repairOperations } from './repairs.ts';
import { reportOperations } from './reports.ts';
import { restoreOperations } from './restore.ts';
import { searchOperation } from './search.ts';
import { signingOperations } from './signing.ts';
import { stickerOperations } from './stickers.ts';
import { taxTimeOperations } from './tax-time.ts';
import { taxOperations } from './taxes.ts';
import { unitOperations } from './units.ts';
import { vendorOperations } from './vendors.ts';
import { walkThroughOperations } from './walk-through.ts';
import { weatherOperation } from './weather.ts';
import { yearOperation } from './year.ts';

const all: Operation[] = [
  ...accountOperations,
  homeOperation,
  putOffOperation,
  searchOperation,
  ...reportOperations,
  ...phoneOperations,
  yearOperation,
  weatherOperation,
  ...backupOperations,
  ...restoreOperations,
  ...clusterOperations,
  ...memberOperations,
  ...houseRuleOperations,
  ...habitOperations,
  ...ownerOperations,
  ...paperOperations,
  ...ownPaperOperations,
  ...propertyOperations,
  ...unitOperations,
  ...expenseOperations,
  ...paymentOperations,
  ...expenseNameOperations,
  ...taxTimeOperations,
  ...billOperations,
  compareBillsOperation,
  earningsOperation,
  ...taxOperations,
  ...repairOperations,
  ...equipmentOperations,
  ...vendorOperations,
  ...signingOperations,
  ...stickerOperations,
  ...priceOperations,
  ...leaseOperations,
  ...rentOperations,
  ...newRentOperations,
  ...bankOperations,
  ...messageOperations,
  ...conditionOperations,
  ...noticeOperations,
  ...proofOperations,
  ...moveInOperations,
  ...walkThroughOperations,
  ...fileOperations,
  ...receiptReadingOperations,
  ...inboxOperations,
  ...listingOperations,
  ...applicationOperations,
  ...draftOperations,
  ...activityOperations,
  ...aiChangeOperations,
  listApprovals,
  getApproval,
  decideApproval((name) => operations.get(name)),
];

/** Everything ypuf can do. The website and agents both use this list. */
export const operations: ReadonlyMap<string, Operation> = new Map(
  all.map((operation) => [operation.name, operation]),
);
