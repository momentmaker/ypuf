import type { BillNeed, PageNeed, ReceiptNeed } from '../../shared/home.ts';
import type { AccountContext } from '../context.ts';

/** ?1 is the person. Every query starts here, so nobody sees a cluster they are not in. */
export const MINE = 'SELECT cluster_id FROM memberships WHERE user_id = ?1';

export type AtProperty<Need> = Need & { propertyId: string };

/** One kind of thing that can light a house's window. */
export interface NeedSource {
  /** `today` is the person's own date. */
  statement: (ctx: AccountContext, today: string) => D1PreparedStatement;
  read: (rows: unknown[], today: string) => AtProperty<BillNeed | ReceiptNeed | PageNeed>[];
}
