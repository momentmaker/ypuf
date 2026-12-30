import { useNavigate } from 'react-router';
import { unitWords } from '../../shared/buildings.ts';
import { firstNamesOf, repairLetter } from '../../shared/letters.ts';
import type { Repair } from '../../shared/repairs.ts';
import { t } from '../../shared/translate.ts';
import { useAccount } from '../account.tsx';
import { op } from '../api.ts';
import { useAction, useRead } from '../data.ts';
import { leaseAt, namesOf } from '../rent.ts';
import { tx } from '../rich.tsx';
import { DrawnRow } from './DrawnRow.tsx';
import { Problem } from './Field.tsx';
import { Thing } from './Thing.tsx';

interface TellTenantProps {
  repair: Repair;
  today: string;
}

/** Writes the tenant a message about a repair. It waits on their lease until someone sends it. */
export function TellTenant({ repair, today }: TellTenantProps) {
  const { clusterId, propertyId, unitId } = repair;
  const { user } = useAccount();
  const navigate = useNavigate();
  const { data: leases } = useRead('list_leases', { clusterId, propertyId, today });
  const lease = leases && leaseAt(leases, unitId, today);
  const write = useAction(async () => {
    if (!lease) return;
    const letter = repairLetter({ lease, sender: user.name || user.email, today }, repair);
    await op('draft_message', { leaseId: lease.id, ...letter });
    navigate(`/leases/${lease.id}#messages`);
  });
  if (!lease) return null;
  return (
    <DrawnRow
      picture={<Thing name="person" />}
      name={namesOf(lease.tenants)}
      about={tx`Lives ${lease.unit === null ? t`here` : t`in ${unitWords(lease.unit)}`}`}
      side={
        <button type="button" className="text-button" disabled={write.isBusy} onClick={() => write.run()}>
          {write.isBusy ? t`One moment…` : t`Tell ${firstNamesOf(lease.tenants)}`}
        </button>
      }
    >
      {write.error && <Problem error={write.error} />}
    </DrawnRow>
  );
}
