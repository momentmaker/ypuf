import { localDate } from '../../shared/format.ts';
import type { ApiError } from '../api.ts';
import { useReadEach } from '../data.ts';
import { nameOf } from '../properties.ts';
import type { Books } from './heard.ts';

/** The most the server sends at once. Also how far back vendors are remembered. */
const MOST_ROWS = 500;

/** Everything the box knows, once all of it is there. Without a part of it, "Marcus paid 1450" would be an expense. */
export function useBooks(clusterIds: string[]): {
  books: Books | null;
  errors: { error: ApiError | undefined }[];
} {
  const today = localDate(new Date());
  const inEach = clusterIds.map((clusterId) => ({ clusterId }));
  const properties = useReadEach('list_properties', inEach);
  const leases = useReadEach(
    'list_leases',
    clusterIds.map((clusterId) => ({ clusterId, today })),
  );
  const bills = useReadEach('list_bills', inEach);
  const expenses = useReadEach(
    'list_expenses',
    clusterIds.map((clusterId) => ({ clusterId, limit: MOST_ROWS })),
  );
  const names = useReadEach('list_expense_names', inEach);
  const reads = [...properties, ...leases, ...bills, ...expenses, ...names];
  if (reads.some(({ data }) => data === undefined)) return { books: null, errors: reads };
  return {
    books: {
      today,
      places: properties.flatMap(({ data = [] }) =>
        data.map((property) => ({
          propertyId: property.id,
          clusterId: property.clusterId,
          name: nameOf(property),
          street: property.street,
          units: property.units,
        })),
      ),
      leases: leases.flatMap(({ data = [] }) => data),
      bills: bills.flatMap(({ data = [] }) => data),
      past: expenses.flatMap(({ data }) => data?.expenses ?? []),
      names: names.flatMap(({ data = [] }, i) =>
        data.map((name) => ({ ...name, clusterId: clusterIds[i] ?? '' })),
      ),
    },
    errors: reads,
  };
}

/** The part of the books that somebody can add to. */
export function booksOf(all: Books, clusterIds: string[]): Books {
  const isTheirs = ({ clusterId }: { clusterId: string }) => clusterIds.includes(clusterId);
  return {
    today: all.today,
    places: all.places.filter(isTheirs),
    leases: all.leases.filter(isTheirs),
    bills: all.bills.filter(isTheirs),
    past: all.past.filter(isTheirs),
    names: all.names.filter(isTheirs),
  };
}
