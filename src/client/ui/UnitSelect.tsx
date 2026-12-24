import { unitWords } from '../../shared/buildings.ts';
import type { Unit } from '../../shared/records.ts';
import { t } from '../../shared/translate.ts';
import { Field } from './Field.tsx';

interface UnitSelectProps {
  units: Unit[];
  value: string | null;
  onChange: (unitId: string | null) => void;
  /** What choosing no unit means, such as "The whole place". Leave out when a unit has to be chosen. */
  whole?: string;
}

/** Shows nothing for a single home. */
export function UnitSelect({ units, value, onChange, whole }: UnitSelectProps) {
  if (units.length === 0) return null;
  return (
    <Field label={t`Which unit?`}>
      {(ids) => (
        <select
          {...ids}
          required={whole === undefined}
          value={value ?? ''}
          onChange={(event) => onChange(event.target.value || null)}
        >
          {whole === undefined ? (
            <option value="" disabled>{t`Choose one`}</option>
          ) : (
            <option value="">{whole}</option>
          )}
          {units.map(({ id, name }) => (
            <option key={id} value={id}>
              {unitWords(name)}
            </option>
          ))}
        </select>
      )}
    </Field>
  );
}
