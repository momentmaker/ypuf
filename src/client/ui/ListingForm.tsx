import type { ChangeEvent } from 'react';
import type { Unit } from '../../shared/records.ts';
import { t } from '../../shared/translate.ts';
import type { TypedListing } from '../listings.ts';
import { Field } from './Field.tsx';
import { UnitSelect } from './UnitSelect.tsx';

interface ListingFormProps {
  typed: TypedListing;
  onType: (typed: TypedListing) => void;
  units: Unit[];
}

export function ListingForm({ typed, onType, units }: ListingFormProps) {
  const typeInto = (field: Exclude<keyof TypedListing, 'unitId' | 'isGuess'>) => ({
    value: typed[field],
    onChange: (event: ChangeEvent<HTMLInputElement | HTMLTextAreaElement>) =>
      onType({ ...typed, [field]: event.target.value }),
  });
  return (
    <div className="form">
      {units.length > 0 && (
        <div id="listing-unitId">
          <UnitSelect
            units={units}
            value={typed.unitId}
            onChange={(unitId) => onType({ ...typed, unitId })}
            whole={t`The whole place`}
          />
        </div>
      )}
      <div id="listing-headline">
        <Field label={t`Headline`}>
          {(ids) => (
            <input
              {...ids}
              {...typeInto('headline')}
              maxLength={120}
              placeholder={t`Sunny three-bedroom near the park`}
            />
          )}
        </Field>
      </div>
      <div id="listing-description">
        <Field
          label={t`Description`}
          hint={t`Describe the place, not who should live there. Leave your phone number and links out.`}
        >
          {(ids) => <textarea {...ids} {...typeInto('description')} maxLength={5000} rows={8} />}
        </Field>
      </div>
      <div className="form-row">
        <div id="listing-rent">
          <Field label={t`Rent a month`}>
            {(ids) => <input {...ids} {...typeInto('rent')} inputMode="decimal" placeholder="1850" />}
          </Field>
        </div>
        <div id="listing-deposit">
          <Field label={t`Deposit`}>
            {(ids) => <input {...ids} {...typeInto('deposit')} inputMode="decimal" placeholder="1850" />}
          </Field>
        </div>
      </div>
      <div className="form-row">
        <div id="listing-availableOn">
          <Field label={t`Available on`}>
            {(ids) => <input {...ids} {...typeInto('availableOn')} type="date" />}
          </Field>
          <label className="check">
            <input
              type="checkbox"
              checked={typed.isGuess}
              onChange={(event) => onType({ ...typed, isGuess: event.target.checked })}
            />
            {t`Only a guess, so say “around”`}
          </label>
        </div>
        <div id="listing-leaseMonths">
          <Field label={t`Lease, in months`} hint={t`1 is month to month.`}>
            {(ids) => <input {...ids} {...typeInto('leaseMonths')} type="number" min={1} max={60} />}
          </Field>
        </div>
      </div>
      <div className="form-row">
        <div id="listing-pets">
          <Field label={t`Pets`}>
            {(ids) => (
              <input {...ids} {...typeInto('pets')} maxLength={200} placeholder={t`Cats and small dogs`} />
            )}
          </Field>
        </div>
        <div id="listing-parking">
          <Field label={t`Parking`}>
            {(ids) => (
              <input {...ids} {...typeInto('parking')} maxLength={200} placeholder={t`Two-car garage`} />
            )}
          </Field>
        </div>
      </div>
      <div className="form-row">
        <div id="listing-laundry">
          <Field label={t`Laundry`}>
            {(ids) => (
              <input
                {...ids}
                {...typeInto('laundry')}
                maxLength={200}
                placeholder={t`Washer and dryer inside`}
              />
            )}
          </Field>
        </div>
        <div id="listing-utilitiesIncluded">
          <Field label={t`Utilities in the rent`}>
            {(ids) => (
              <input
                {...ids}
                {...typeInto('utilitiesIncluded')}
                maxLength={200}
                placeholder={t`Water, or None`}
              />
            )}
          </Field>
        </div>
      </div>
      <Field label={t`Anything else good to know`}>
        {(ids) => <textarea {...ids} {...typeInto('otherFacts')} maxLength={5000} rows={3} />}
      </Field>
      <div id="listing-contact">
        <Field label={t`How to reach you`} hint={t`Sites ask for this in a box of its own.`}>
          {(ids) => (
            <input {...ids} {...typeInto('contact')} maxLength={200} placeholder={t`Text 512-555-0100`} />
          )}
        </Field>
      </div>
    </div>
  );
}
