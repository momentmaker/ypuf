import type { Cluster } from '../shared/records.ts';
import { t } from '../shared/translate.ts';

/** Everybody starts with a cluster called “My rentals”, so one that is shared often has the same name as their own. */
export function tellApart(clusters: Cluster[]): Cluster[] {
  return clusters.map((cluster) => {
    const { id, name, sharedBy } = cluster;
    const hasTwin = clusters.some((other) => other.id !== id && other.name === name);
    return hasTwin && sharedBy !== null ? { ...cluster, name: [name, sharedBy].join(t`, `) } : cluster;
  });
}
