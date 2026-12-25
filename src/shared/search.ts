export const FOUND_KINDS = [
  'property',
  'lease',
  'expense',
  'bill',
  'repair',
  'equipment',
  'vendor',
  'listing',
  'file',
] as const;
export type FoundKind = (typeof FOUND_KINDS)[number];

export interface Found {
  kind: FoundKind;
  id: string;
  clusterId: string;
  propertyId: string | null;
  title: string;
  detail: string | null;
  /** What the owner calls the rental it's for. */
  place: string | null;
  on: string | null;
  amount: string | null;
}

export interface SearchResult {
  /** The newest of each kind first. */
  found: Found[];
  /** Kinds with more than fit. A longer search finds those. */
  hasMore: FoundKind[];
}
