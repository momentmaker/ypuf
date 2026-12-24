import { type ReactNode, useId } from 'react';
import { t } from '../../shared/translate.ts';
import { emptyUnit, nextUnitName, type TypedUnit } from '../units.ts';

interface UnitsEditorProps {
  units: TypedUnit[];
  onChange: (units: TypedUnit[]) => void;
  /** How to remove a unit that is already saved. New ones just go away. */
  removeSaved?: (unit: TypedUnit) => ReactNode;
}

const NUMBERS = [
  { part: 'bedrooms', label: t`Beds`, min: 0, step: 1 },
  { part: 'bathrooms', label: t`Baths`, min: 0, step: 0.25 },
  { part: 'squareFeet', label: t`Sq ft`, min: 1, step: 1 },
] as const;

export function UnitsEditor({ units, onChange, removeSaved }: UnitsEditorProps) {
  const id = useId();
  const change = (key: string, part: Partial<TypedUnit>) =>
    onChange(units.map((unit) => (unit.key === key ? { ...unit, ...part } : unit)));
  return (
    <fieldset className="units">
      <legend>{t`Units`}</legend>
      <table>
        <thead>
          <tr>
            <th scope="col" id={`${id}-name`}>{t`Name`}</th>
            {NUMBERS.map(({ part, label }) => (
              <th key={part} scope="col" id={`${id}-${part}`}>
                {label}
              </th>
            ))}
            <th scope="col">
              <span className="unseen">{t`Remove`}</span>
            </th>
          </tr>
        </thead>
        <tbody>
          {units.map((unit) => (
            <tr key={unit.key}>
              <td>
                <input
                  id={`${id}-${unit.key}`}
                  className="input"
                  aria-labelledby={`${id}-name`}
                  required
                  maxLength={60}
                  autoComplete="off"
                  value={unit.name}
                  onChange={(event) => change(unit.key, { name: event.target.value })}
                />
              </td>
              {NUMBERS.map(({ part, min, step }) => (
                <td key={part}>
                  <input
                    aria-labelledby={`${id}-${unit.key} ${id}-${part}`}
                    className="input"
                    type="number"
                    inputMode="decimal"
                    min={min}
                    step={step}
                    value={unit[part]}
                    onChange={(event) => change(unit.key, { [part]: event.target.value })}
                  />
                </td>
              ))}
              <td>
                {unit.unitId !== null
                  ? removeSaved?.(unit)
                  : units.length > 2 && (
                      <button
                        type="button"
                        className="text-button quiet"
                        aria-label={t`Remove ${unit.name || t`this unit`}`}
                        onClick={() => onChange(units.filter((one) => one.key !== unit.key))}
                      >{t`Remove`}</button>
                    )}
              </td>
            </tr>
          ))}
        </tbody>
      </table>
      <button
        type="button"
        className="text-button"
        onClick={() => onChange([...units, emptyUnit(nextUnitName(units))])}
      >{t`Add a unit`}</button>
    </fieldset>
  );
}
