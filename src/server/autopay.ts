import { localDate } from '../shared/format.ts';
import { type AccountContext, AUTOPAY_NAME } from './context.ts';
import { execute } from './execute.ts';

const MOST_PER_RUN = 50;
/** The last place in the US where a day begins, so nothing is recorded before its date anywhere. */
const LAST_ZONE = 'Pacific/Honolulu';

interface DueBill {
  id: string;
  dueOn: string;
  userId: string;
}

/** Puts bills that pay themselves in the books on their due date. Runs every hour. */
export async function payDueBills(base: Omit<AccountContext, 'actor'>): Promise<void> {
  const { results } = await base.db
    .prepare(
      `SELECT * FROM (
         SELECT b.id, b.due_on AS dueOn, (
           SELECT m.user_id FROM memberships m LEFT JOIN properties p ON p.id = b.property_id
           WHERE m.cluster_id = b.cluster_id AND m.role IN ('manager', 'admin')
           ORDER BY m.user_id = p.account_id DESC, m.role = 'admin' DESC, m.created_at LIMIT 1) AS userId
         FROM bills b WHERE b.pays_itself = 1 AND b.expense_id IS NULL AND b.due_on <= ?)
       WHERE userId IS NOT NULL ORDER BY dueOn LIMIT ${MOST_PER_RUN}`,
    )
    .bind(localDate(base.now, LAST_ZONE))
    .all<DueBill>();
  const failures: unknown[] = [];
  for (const { id, dueOn, userId } of results) {
    const actor = { userId, agentName: AUTOPAY_NAME, canWrite: true };
    try {
      await execute({ ...base, actor }, 'pay_bill', { billId: id, paidOn: dueOn });
    } catch (error) {
      failures.push(error);
    }
  }
  if (failures.length > 0) throw new AggregateError(failures, 'Some bills were not recorded');
}
