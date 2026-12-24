import { PROPERTY_KINDS, type PropertyKind } from '../../shared/records.ts';
import { STATES } from '../street/sky.ts';
import { Field } from './Field.tsx';

const KIND_NAMES: Record<PropertyKind, string> = {
  single_family: 'House, condo, or townhouse',
  multi_family: 'Duplex or apartments',
  short_term: 'Short-term rental',
  commercial: 'Shop or office',
  land: 'Land',
  other: 'Something else',
};

export interface Address {
  street: string;
  city: string;
  state: string;
  zip: string;
  kind: PropertyKind;
}

interface AddressFieldsProps<T extends Address> {
  value: T;
  onChange: (value: T) => void;
}

export function AddressFields<T extends Address>({ value, onChange }: AddressFieldsProps<T>) {
  const typeInto = (part: 'street' | 'city' | 'state' | 'zip') => ({
    value: value[part],
    onChange: (event: { target: { value: string } }) => onChange({ ...value, [part]: event.target.value }),
  });
  return (
    <>
      <Field label="Street address">
        {(ids) => (
          <input {...ids} {...typeInto('street')} required maxLength={200} autoComplete="address-line1" />
        )}
      </Field>
      <Field label="City">
        {(ids) => (
          <input {...ids} {...typeInto('city')} required maxLength={100} autoComplete="address-level2" />
        )}
      </Field>
      <div className="form-row">
        <Field label="State">
          {(ids) => (
            <select {...ids} {...typeInto('state')} autoComplete="address-level1">
              {STATES.map((state) => (
                <option key={state}>{state}</option>
              ))}
            </select>
          )}
        </Field>
        <Field label="ZIP code">
          {(ids) => (
            <input
              {...ids}
              {...typeInto('zip')}
              required
              inputMode="numeric"
              pattern="\d{5}(-\d{4})?"
              title="Five numbers, such as 78664"
              autoComplete="postal-code"
            />
          )}
        </Field>
      </div>
      <Field label="What kind is it?">
        {(ids) => (
          <select
            {...ids}
            value={value.kind}
            onChange={(event) => onChange({ ...value, kind: event.target.value as PropertyKind })}
          >
            {PROPERTY_KINDS.map((kind) => (
              <option key={kind} value={kind}>
                {KIND_NAMES[kind]}
              </option>
            ))}
          </select>
        )}
      </Field>
    </>
  );
}
