import type { ChangeEvent } from 'react';
import type { Unit } from '../../shared/records.ts';
import type { TypedListing } from '../listings.ts';
import { Field } from './Field.tsx';
import { UnitSelect } from './UnitSelect.tsx';

interface ListingFormProps {
  typed: TypedListing;
  onType: (typed: TypedListing) => void;
  units: Unit[];
}

export function ListingForm({ typed, onType, units }: ListingFormProps) {
  const typeInto = (field: Exclude<keyof TypedListing, 'unitId'>) => ({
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
            whole="The whole place"
          />
        </div>
      )}
      <div id="listing-headline">
        <Field label="Headline">
          {(ids) => (
            <input
              {...ids}
              {...typeInto('headline')}
              maxLength={120}
              placeholder="Sunny three-bedroom near the park"
            />
          )}
        </Field>
      </div>
      <div id="listing-description">
        <Field
          label="Description"
          hint="Describe the place, not who should live there. Leave your phone number and links out."
        >
          {(ids) => <textarea {...ids} {...typeInto('description')} maxLength={5000} rows={8} />}
        </Field>
      </div>
      <div className="form-row">
        <div id="listing-rent">
          <Field label="Rent a month">
            {(ids) => <input {...ids} {...typeInto('rent')} inputMode="decimal" placeholder="1850" />}
          </Field>
        </div>
        <div id="listing-deposit">
          <Field label="Deposit">
            {(ids) => <input {...ids} {...typeInto('deposit')} inputMode="decimal" placeholder="1850" />}
          </Field>
        </div>
      </div>
      <div className="form-row">
        <div id="listing-availableOn">
          <Field label="Available on">
            {(ids) => <input {...ids} {...typeInto('availableOn')} type="date" />}
          </Field>
        </div>
        <div id="listing-leaseMonths">
          <Field label="Lease, in months" hint="1 is month to month.">
            {(ids) => <input {...ids} {...typeInto('leaseMonths')} type="number" min={1} max={60} />}
          </Field>
        </div>
      </div>
      <div className="form-row">
        <div id="listing-pets">
          <Field label="Pets">
            {(ids) => (
              <input {...ids} {...typeInto('pets')} maxLength={200} placeholder="Cats and small dogs" />
            )}
          </Field>
        </div>
        <div id="listing-parking">
          <Field label="Parking">
            {(ids) => (
              <input {...ids} {...typeInto('parking')} maxLength={200} placeholder="Two-car garage" />
            )}
          </Field>
        </div>
      </div>
      <div className="form-row">
        <div id="listing-laundry">
          <Field label="Laundry">
            {(ids) => (
              <input
                {...ids}
                {...typeInto('laundry')}
                maxLength={200}
                placeholder="Washer and dryer inside"
              />
            )}
          </Field>
        </div>
        <div id="listing-utilitiesIncluded">
          <Field label="Utilities in the rent">
            {(ids) => (
              <input
                {...ids}
                {...typeInto('utilitiesIncluded')}
                maxLength={200}
                placeholder="Water, or None"
              />
            )}
          </Field>
        </div>
      </div>
      <Field label="Anything else good to know">
        {(ids) => <textarea {...ids} {...typeInto('otherFacts')} maxLength={5000} rows={3} />}
      </Field>
      <Field label="How to reach you" hint="Sites ask for this in a box of its own.">
        {(ids) => <input {...ids} {...typeInto('contact')} maxLength={200} placeholder="Text 512-555-0100" />}
      </Field>
    </div>
  );
}
