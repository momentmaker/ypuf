import { useState } from 'react';
import { Link, useNavigate } from 'react-router';
import type { Property } from '../../shared/records.ts';
import { plural, t } from '../../shared/translate.ts';
import { useRead } from '../data.ts';
import { Problem } from './Field.tsx';
import { RepairForm } from './RepairForm.tsx';
import { RepairRows } from './RepairRows.tsx';
import { Section } from './Section.tsx';

interface PropertyRepairsProps {
  property: Property;
  today: string;
  canWrite: boolean;
}

export function PropertyRepairs({ property, today, canWrite }: PropertyRepairsProps) {
  const { id: propertyId, clusterId } = property;
  const { data: repairs, error } = useRead('list_repairs', { clusterId, propertyId });
  const [isAdding, setAdding] = useState(false);
  const navigate = useNavigate();
  const open = repairs?.filter(({ status }) => status !== 'done') ?? [];
  const done = repairs?.filter(({ status }) => status === 'done') ?? [];
  return (
    <Section
      id="repairs"
      title={t`Repairs`}
      action={
        canWrite &&
        !isAdding && (
          <button
            type="button"
            className="text-button"
            onClick={() => setAdding(true)}
          >{t`Add a repair`}</button>
        )
      }
    >
      <Problem error={error} />
      {isAdding && (
        <RepairForm
          properties={[property]}
          onSaved={(id) => navigate(`/repairs/${id}`)}
          onClose={() => setAdding(false)}
        />
      )}
      {repairs && open.length === 0 && !isAdding && <p className="nothing">{t`Nothing to fix.`}</p>}
      <RepairRows repairs={open} today={today} canWrite={canWrite} />
      {done.length > 0 && (
        <details className="more">
          <summary>{plural(done.length, 'finished repair')}</summary>
          <RepairRows repairs={done} today={today} canWrite={canWrite} />
        </details>
      )}
      <p className="after-table">
        <Link to={`/properties/${propertyId}/stickers`}>{t`Stickers for inside`}</Link>
        <span className="soft">{t`: where the water shuts off, and a way to report what broke`}</span>
      </p>
    </Section>
  );
}
