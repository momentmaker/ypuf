import type { ClusterContext } from './context.ts';

/**
 * Rent each property took in during a year, in cents by property id, for line 3 of Schedule E.
 * Empty until leases and rent exist. A property that isn't in the map has no rent recorded.
 */
export async function rentReceived(
  _ctx: ClusterContext,
  _clusterId: string,
  _year: number,
): Promise<Map<string, number>> {
  return new Map();
}
