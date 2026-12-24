import { type FormEvent, useState } from 'react';
import { useNavigate, useParams } from 'react-router';
import type { PropertyWithOwners } from '../../shared/records.ts';
import { useRole } from '../account.tsx';
import { ApiError, op } from '../api.ts';
import { useAction, useRead } from '../data.ts';
import { plural, readAmount } from '../format.ts';
import { houseOf, nameOf } from '../properties.ts';
import { type Address, AddressFields } from '../ui/AddressFields.tsx';
import { Confirm } from '../ui/Confirm.tsx';
import { SayToAi } from '../ui/CopyText.tsx';
import { Field, Problem } from '../ui/Field.tsx';
import { HousePicker } from '../ui/HousePicker.tsx';
import { OwnerShares } from '../ui/OwnerShares.tsx';
import { Section } from '../ui/Section.tsx';
import { Page } from '../ui/Shell.tsx';
import { Failed } from './Failed.tsx';

export function EditPropertyPage() {
  const { propertyId = '' } = useParams();
  const { data: property, error, reload } = useRead('get_property', { propertyId });
  if (property) return <EditProperty key={propertyId} property={property} />;
  return error ? <Failed error={error} onRetry={reload} /> : <Page title="Property">{null}</Page>;
}

interface Typed extends Address {
  nickname: string;
  county: string;
  bedrooms: string;
  bathrooms: string;
  squareFeet: string;
  yearBuilt: string;
  purchasedOn: string;
  purchasePrice: string;
  notes: string;
}

const text = (value: string | number | null) => (value === null ? '' : String(value));

function typedFrom(property: PropertyWithOwners): Typed {
  const { street, city, state, zip, kind } = property;
  return {
    street,
    city,
    state,
    zip,
    kind,
    nickname: text(property.nickname),
    county: text(property.county),
    bedrooms: text(property.bedrooms),
    bathrooms: text(property.bathrooms),
    squareFeet: text(property.squareFeet),
    yearBuilt: text(property.yearBuilt),
    purchasedOn: text(property.purchasedOn),
    purchasePrice: text(property.purchasePrice),
    notes: text(property.notes),
  };
}

const textOrNull = (typed: string) => typed.trim() || null;
const numberOrNull = (typed: string) => (typed.trim() === '' ? null : Number(typed));

function toFields({ street, city, state, zip, kind, ...typed }: Typed) {
  const purchasePrice = readAmount(typed.purchasePrice);
  if (typed.purchasePrice.trim() && purchasePrice === null) {
    throw new ApiError('invalid_input', 'Write the price like 285000.');
  }
  return {
    street,
    city,
    state,
    zip,
    kind,
    nickname: textOrNull(typed.nickname),
    county: textOrNull(typed.county),
    bedrooms: numberOrNull(typed.bedrooms),
    bathrooms: numberOrNull(typed.bathrooms),
    squareFeet: numberOrNull(typed.squareFeet),
    yearBuilt: numberOrNull(typed.yearBuilt),
    purchasedOn: textOrNull(typed.purchasedOn),
    purchasePrice,
    notes: textOrNull(typed.notes),
  };
}

function EditProperty({ property }: { property: PropertyWithOwners }) {
  const { id: propertyId } = property;
  const { canWrite, isAdmin } = useRole(property.clusterId);
  const navigate = useNavigate();
  const [typed, setTyped] = useState(() => typedFrom(property));
  const [house, setHouse] = useState(() => houseOf(property));
  const here = `/properties/${propertyId}`;
  const save = useAction(async () => {
    await op('update_property', { propertyId, ...toFields(typed), house });
    navigate(here);
  });
  const submit = (event: FormEvent) => {
    event.preventDefault();
    void save.run();
  };
  const typeInto = (part: Exclude<keyof Typed, keyof Address>) => ({
    value: typed[part],
    onChange: (event: { target: { value: string } }) =>
      setTyped((all) => ({ ...all, [part]: event.target.value })),
  });
  const { data: expenses } = useRead('list_expenses', {
    clusterId: property.clusterId,
    propertyId,
    limit: 1,
  });

  if (!canWrite) {
    return (
      <Page title={nameOf(property)} back={{ to: here, label: nameOf(property) }}>
        <p>You can see this property, but not change it.</p>
      </Page>
    );
  }
  return (
    <Page title={`Edit ${nameOf(property)}`} back={{ to: here, label: 'Back to it' }} house={house} isAwake>
      <form onSubmit={submit}>
        <div className="form split">
          <div className="form">
            <AddressFields value={typed} onChange={setTyped} />
            <Field label="Nickname" hint="Shown instead of the address.">
              {(ids) => <input {...ids} {...typeInto('nickname')} maxLength={100} />}
            </Field>
            <div className="form-row">
              <Field label="Bedrooms">
                {(ids) => (
                  <input {...ids} {...typeInto('bedrooms')} type="number" min={0} max={1000} step="any" />
                )}
              </Field>
              <Field label="Bathrooms">
                {(ids) => (
                  <input {...ids} {...typeInto('bathrooms')} type="number" min={0} max={1000} step={0.25} />
                )}
              </Field>
            </div>
            <div className="form-row">
              <Field label="Square feet">
                {(ids) => <input {...ids} {...typeInto('squareFeet')} type="number" min={1} />}
              </Field>
              <Field label="Year built">
                {(ids) => <input {...ids} {...typeInto('yearBuilt')} type="number" min={1900} max={2200} />}
              </Field>
            </div>
            <div className="form-row">
              <Field label="Bought on">
                {(ids) => <input {...ids} {...typeInto('purchasedOn')} type="date" />}
              </Field>
              <Field label="Price paid">
                {(ids) => <input {...ids} {...typeInto('purchasePrice')} inputMode="decimal" />}
              </Field>
            </div>
            <Field label="County">
              {(ids) => <input {...ids} {...typeInto('county')} maxLength={100} />}
            </Field>
            <Field label="Notes">
              {(ids) => <textarea {...ids} {...typeInto('notes')} maxLength={5000} />}
            </Field>
          </div>
          <div className="form">
            <HousePicker house={house} onChange={setHouse} />
            <SayToAi
              text={`Look at this photo of the front of ${property.street}. In ypuf, set how its house looks: the closest style, and the real colors of the walls, roof, and door in daylight.`}
            >
              Or give your AI a photo of it and say:
            </SayToAi>
          </div>
        </div>
        <div className="save-bar">
          <button type="submit" className="button" disabled={save.isBusy}>
            {save.isBusy ? 'Saving…' : 'Save'}
          </button>
          <Problem error={save.error} />
        </div>
      </form>
      <OwnerShares property={property} />
      {isAdmin && (
        <Section title="Delete it">
          <p>Sold it? Download everything from Settings first, then delete it here.</p>
          <Confirm
            label={`Delete ${nameOf(property)}`}
            question={`Delete ${nameOf(property)}?`}
            yes="Delete it all"
            onYes={async () => {
              await op('delete_property', { propertyId });
              navigate('/properties', { replace: true });
            }}
          >
            Its {expenses?.count ? plural(expenses.count, 'expense') : 'records'}, bills, receipts, photos,
            and papers go with it, for good.
          </Confirm>
        </Section>
      )}
    </Page>
  );
}
