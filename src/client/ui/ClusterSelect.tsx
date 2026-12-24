import { useSearchParams } from 'react-router';
import type { Cluster } from '../../shared/records.ts';
import { t } from '../../shared/translate.ts';
import { useAccount } from '../account.tsx';

const PARAM = 'cluster';

/** The cluster in the address, or the first one. Undefined when nothing is shared with this person yet. */
export function useChosenCluster(): Cluster | undefined {
  const { clusters } = useAccount();
  const [params] = useSearchParams();
  return clusters.find(({ id }) => id === params.get(PARAM)) ?? clusters[0];
}

/** Shows nothing for the many people with only one. */
export function ClusterSelect({ value }: { value: string }) {
  const { clusters } = useAccount();
  const [, setParams] = useSearchParams();
  if (clusters.length < 2) return null;
  return (
    <select
      aria-label={t`Cluster`}
      className="input"
      value={value}
      onChange={(event) => setParams({ [PARAM]: event.target.value }, { replace: true })}
    >
      {clusters.map(({ id, name }) => (
        <option key={id} value={id}>
          {name}
        </option>
      ))}
    </select>
  );
}
