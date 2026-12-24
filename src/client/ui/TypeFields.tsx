import { BUILDING_IDS, BUILDINGS, type Building, KIND_NAMES } from '../../shared/buildings.ts';
import type { PropertyKind } from '../../shared/records.ts';
import { t } from '../../shared/translate.ts';
import { Field } from './Field.tsx';

/** Places that aren't homes. Their kind says it all. */
const OTHER_PLACES = ['commercial', 'land', 'other'] as const;

export interface PlaceType {
  kind: PropertyKind;
  building: Building | null;
}

/** Records from before anyone said which building it is. */
const LIKELY_BUILDING: Partial<Record<PropertyKind, Building>> = {
  single_family: 'house',
  multi_family: 'apartments',
  short_term: 'house',
};

interface TypeFieldsProps {
  value: PlaceType;
  onChange: (value: PlaceType) => void;
}

export function TypeFields({ value, onChange }: TypeFieldsProps) {
  const building = value.building ?? LIKELY_BUILDING[value.kind] ?? null;
  const isNightly = value.kind === 'short_term';
  const kindOf = (chosen: Building, nightly: boolean): PropertyKind =>
    nightly ? 'short_term' : BUILDINGS[chosen].kind;
  const choose = (chosen: string) => {
    const other = OTHER_PLACES.find((place) => place === chosen);
    if (other) onChange({ kind: other, building: null });
    else onChange({ kind: kindOf(chosen as Building, isNightly), building: chosen as Building });
  };
  return (
    <>
      <Field label={t`What is it?`}>
        {(ids) => (
          <select {...ids} value={building ?? value.kind} onChange={(event) => choose(event.target.value)}>
            {BUILDING_IDS.map((id) => (
              <option key={id} value={id}>
                {BUILDINGS[id].label}
              </option>
            ))}
            {OTHER_PLACES.map((kind) => (
              <option key={kind} value={kind}>
                {KIND_NAMES[kind]}
              </option>
            ))}
          </select>
        )}
      </Field>
      {building && (
        <label className="check">
          <input
            type="checkbox"
            checked={isNightly}
            onChange={(event) => onChange({ kind: kindOf(building, event.target.checked), building })}
          />
          {t`Rented by the night`}
        </label>
      )}
    </>
  );
}
