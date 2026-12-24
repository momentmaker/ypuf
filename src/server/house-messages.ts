import { HOME_TIME_ZONE } from '../shared/report.ts';
import { type AccountContext, type ClusterContext, RULES_NAME } from './context.ts';
import { AppError } from './errors.ts';
import { execute } from './execute.ts';
import { readHouseRules } from './operations/house-rules.ts';
import { messagesDue } from './operations/usual-messages.ts';

/** Nobody wants a rent reminder at three in the morning. */
const FIRST_HOUR = 9;
const LAST_HOUR = 18;

interface Follower {
  clusterId: string;
  userId: string | null;
}

const hourOf = (now: Date): number =>
  Number(now.toLocaleString('en-US', { hour: 'numeric', hourCycle: 'h23', timeZone: HOME_TIME_ZONE }));

/** The same words may be waiting already, because an AI wrote them or an email didn't go out. */
async function writeOnce(
  ctx: ClusterContext,
  { leaseId, about, subject, body }: Awaited<ReturnType<typeof messagesDue>>[number],
): Promise<string> {
  const waiting = await ctx.db
    .prepare('SELECT id FROM messages WHERE lease_id = ? AND subject = ? AND body = ? AND sent_at IS NULL')
    .bind(leaseId, subject, body)
    .first<string>('id');
  if (waiting) return waiting;
  const { id } = (await execute(ctx, 'draft_usual_message', { leaseId, about })) as { id: string };
  return id;
}

async function followRules(ctx: ClusterContext): Promise<void> {
  const due = await messagesDue(ctx, await readHouseRules(ctx));
  for (const message of due.filter(({ to }) => to.length > 0)) {
    await execute(ctx, 'send_message', { messageId: await writeOnce(ctx, message) });
  }
}

/** Sends what the house rules allow, so that nobody has to, and no AI either. Runs every hour. */
export async function sendWhatRulesAllow(base: Omit<AccountContext, 'actor'>): Promise<void> {
  const hour = hourOf(base.now);
  if (base.settings.isDemo || hour < FIRST_HOUR || hour > LAST_HOUR) return;
  const { results } = await base.db
    .prepare(
      `SELECT r.cluster_id AS clusterId, (
         SELECT user_id FROM memberships m WHERE m.cluster_id = r.cluster_id AND m.role = 'admin'
         ORDER BY m.user_id = r.set_by DESC, m.created_at LIMIT 1) AS userId
       FROM house_rules r WHERE reminder_days IS NOT NULL OR tells_of_visits = 1 OR warns_of_freeze = 1`,
    )
    .all<Follower>();
  const failures: unknown[] = [];
  for (const { clusterId, userId } of results) {
    if (userId === null) continue;
    const actor = { userId, agentName: RULES_NAME, canWrite: true };
    try {
      await followRules({ ...base, actor, clusterId, role: 'admin' });
    } catch (error) {
      const isEnoughForToday = error instanceof AppError && error.code === 'limit_reached';
      if (!isEnoughForToday) failures.push(error);
    }
  }
  if (failures.length > 0) throw new AggregateError(failures, 'Some messages did not go out');
}
