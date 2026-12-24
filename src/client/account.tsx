import { createContext, use } from 'react';
import type { Account, Cluster } from '../shared/records.ts';
import { roleAllows } from '../shared/roles.ts';

const AccountContext = createContext<Account | null>(null);

export const AccountProvider = AccountContext;

export function useAccount(): Account {
  const account = use(AccountContext);
  if (!account) throw new Error('useAccount needs a signed-in person');
  return account;
}

/** The clusters this person may add things to. */
export function useWritableClusters(): Cluster[] {
  return useAccount().clusters.filter((cluster) => roleAllows(cluster.role, 'manager'));
}

export function useRole(clusterId: string | undefined) {
  const role = useAccount().clusters.find((cluster) => cluster.id === clusterId)?.role ?? 'viewer';
  return { canWrite: roleAllows(role, 'manager'), isAdmin: role === 'admin' };
}

export function hasRoom({ propertyLimit, propertiesUsed }: Account): boolean {
  return propertyLimit === null || propertiesUsed < propertyLimit;
}
