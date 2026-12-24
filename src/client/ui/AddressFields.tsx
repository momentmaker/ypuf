import { t } from '../../shared/translate.ts';
import { STATES } from '../street/sky.ts';
import { Field } from './Field.tsx';

export interface Address {
  street: string;
  city: string;
  state: string;
  zip: string;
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
      <Field label={t`Street address`}>
        {(ids) => (
          <input {...ids} {...typeInto('street')} required maxLength={200} autoComplete="address-line1" />
        )}
      </Field>
      <Field label={t`City`}>
        {(ids) => (
          <input {...ids} {...typeInto('city')} required maxLength={100} autoComplete="address-level2" />
        )}
      </Field>
      <div className="form-row">
        <Field label={t`State`}>
          {(ids) => (
            <select {...ids} {...typeInto('state')} autoComplete="address-level1">
              {STATES.map((state) => (
                <option key={state}>{state}</option>
              ))}
            </select>
          )}
        </Field>
        <Field label={t`ZIP code`}>
          {(ids) => (
            <input
              {...ids}
              {...typeInto('zip')}
              required
              inputMode="numeric"
              pattern="\d{5}(-\d{4})?"
              title={t`Five numbers, such as 78664`}
              autoComplete="postal-code"
            />
          )}
        </Field>
      </div>
    </>
  );
}
