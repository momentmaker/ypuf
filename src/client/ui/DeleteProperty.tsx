import { useNavigate } from 'react-router';
import type { Property } from '../../shared/records.ts';
import { plural, t } from '../../shared/translate.ts';
import { op } from '../api.ts';
import { useRead } from '../data.ts';
import { nameOf } from '../properties.ts';
import { tx } from '../rich.tsx';
import { Confirm } from './Confirm.tsx';

interface DeletePropertyProps {
  property: Property;
  label: string;
  isQuiet?: boolean;
}

/** Only for admins, because nothing brings a property back. */
export function DeleteProperty({ property, label, isQuiet = false }: DeletePropertyProps) {
  const { id: propertyId, clusterId } = property;
  const navigate = useNavigate();
  const { data: expenses } = useRead('list_expenses', { clusterId, propertyId, limit: 1 });
  return (
    <Confirm
      label={label}
      question={t`Delete ${nameOf(property)}?`}
      yes={t`Delete it all`}
      isQuiet={isQuiet}
      onYes={async () => {
        await op('delete_property', { propertyId });
        navigate('/properties', { replace: true });
      }}
    >{tx`Its ${expenses?.count ? plural(expenses.count, 'expense') : t`records`}, bills, receipts, photos, and papers go with it, for good. Save signed leases first, because the law wants some of them kept for years.`}</Confirm>
  );
}
