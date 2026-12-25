import { useState } from 'react';
import { unitWords } from '../../shared/buildings.ts';
import { type Equipment, equipmentName } from '../../shared/equipment.ts';
import { localDate } from '../../shared/format.ts';
import type { Property } from '../../shared/records.ts';
import { known, t } from '../../shared/translate.ts';
import { op } from '../api.ts';
import { useAction, useRead } from '../data.ts';
import { ageWords, isWarrantyEnding, labelWords, needsLook, warrantyWords } from '../equipment.ts';
import { EquipmentForm } from './EquipmentForm.tsx';
import { Problem } from './Field.tsx';
import { fileUrl } from './FileThumb.tsx';
import { LitWindow } from './Icon.tsx';
import { Section } from './Section.tsx';

interface HouseBookProps {
  property: Property;
  canWrite: boolean;
}

/** What is in the house, how old it is, and until when it's under warranty. */
export function HouseBook({ property, canWrite }: HouseBookProps) {
  const { id: propertyId, clusterId } = property;
  const { data: things, error } = useRead('list_equipment', { clusterId, propertyId });
  /** The id of the one that is open, or 'new'. */
  const [open, setOpen] = useState<string | null>(null);
  const close = () => setOpen(null);
  if (!canWrite && things?.length === 0) return null;
  return (
    <Section
      id="book"
      title={t`House book`}
      action={
        canWrite &&
        open !== 'new' && (
          <button
            type="button"
            className="text-button"
            onClick={() => setOpen('new')}
          >{t`Add something`}</button>
        )
      }
    >
      <Problem error={error} />
      {open === 'new' && <EquipmentForm property={property} onClose={close} />}
      {things?.length === 0 && open !== 'new' && (
        <p>{t`Take a photo of the label on the water heater, the AC, or the fridge. When it breaks, the model, the age, and the warranty are right here.`}</p>
      )}
      {things && things.length > 0 && (
        <ul className="rows">
          {things.map((one) => (
            <li key={one.id}>
              {open === one.id ? (
                <EquipmentForm property={property} equipment={one} onClose={close} />
              ) : (
                <Thing one={one} canWrite={canWrite} onEdit={() => setOpen(one.id)} />
              )}
            </li>
          ))}
        </ul>
      )}
    </Section>
  );
}

function Thing({ one, canWrite, onEdit }: { one: Equipment; canWrite: boolean; onEdit: () => void }) {
  const today = localDate(new Date());
  const see = useAction(() => op('update_equipment', { equipmentId: one.id, isWarrantySeen: true }));
  const lines = [labelWords(one), ageWords(one, today), warrantyWords(one, today), one.notes];
  return (
    <div className="row">
      {needsLook(one, today) && <LitWindow />}
      <span className="grow">
        <span className="name">
          {known(equipmentName(one))}
          {one.unit !== null && `, ${unitWords(one.unit)}`}
        </span>
        {lines.map(
          (line) =>
            line && (
              <span key={line} className="soft">
                {line}
              </span>
            ),
        )}
        {one.photoId && (
          <a href={fileUrl(one.photoId)} target="_blank" rel="noreferrer">{t`See the label`}</a>
        )}
      </span>
      {canWrite && (
        <span className="row-actions">
          {isWarrantyEnding(one, today) && (
            <button type="button" className="do" disabled={see.isBusy} onClick={() => see.run()}>
              {see.isBusy ? t`Saving…` : t`Got it`}
            </button>
          )}
          <button type="button" className="text-button" onClick={onEdit}>{t`Edit`}</button>
        </span>
      )}
      <Problem error={see.error} />
    </div>
  );
}
