import type { Account, Cluster } from '../shared/records.ts';
import { roleAllows } from '../shared/roles.ts';

/** Who takes receipts on this device, and for which clusters. */
export interface Me {
  userId: string;
  clusters: Pick<Cluster, 'id' | 'name'>[];
}

const ME_KEY = 'ypuf.me';

export const meIn = ({ user, clusters }: Account): Me => ({
  userId: user.id,
  clusters: clusters.filter(({ role }) => roleAllows(role, 'manager')).map(({ id, name }) => ({ id, name })),
});

/** So that receipts can be taken with no signal, before anybody could ask the server who this is. */
export function rememberMe(me: Me): void {
  localStorage.setItem(ME_KEY, JSON.stringify(me));
}

export function forgetMe(): void {
  localStorage.removeItem(ME_KEY);
}

export function whoWasHere(): Me | null {
  const kept = localStorage.getItem(ME_KEY);
  return kept === null ? null : (JSON.parse(kept) as Me);
}
