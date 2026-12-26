import { type FormEvent, useState } from 'react';
import { useNavigate, useParams } from 'react-router';
import { unitWords, usualUnitNames } from '../../shared/buildings.ts';
import { landSharePercent } from '../../shared/depreciation.ts';
import { readAmount } from '../../shared/format.ts';
import { toCents } from '../../shared/money.ts';
import type { PropertyWithOwners } from '../../shared/records.ts';
import { plural, t } from '../../shared/translate.ts';
import { useRole } from '../account.tsx';
import { ApiError, op } from '../api.ts';
import { useAction, useRead } from '../data.ts';
import { houseOf, nameOf } from '../properties.ts';
import { tx } from '../rich.tsx';
import { type Address, AddressFields } from '../ui/AddressFields.tsx';
import { Confirm } from '../ui/Confirm.tsx';
import { SayToAi } from '../ui/CopyText.tsx';
import { Field, Problem } from '../ui/Field.tsx';
import { HousePicker } from '../ui/HousePicker.tsx';
import { OwnerShares } from '../ui/OwnerShares.tsx';
import { Section } from '../ui/Section.tsx';
import { Page } from '../ui/Shell.tsx';
import { type PlaceType, TypeFields } from '../ui/TypeFields.tsx';
import { UnitsEditor } from '../ui/UnitsEditor.tsx';
import { emptyUnit, typedUnit, unitFields } from '../units.ts';
import { Failed } from './Failed.tsx';

export function EditPropertyPage() {
  const { propertyId = '' } = useParams();
  const { data: property, error, reload } = useRead('get_property', { propertyId });
  if (property) return <EditProperty key={propertyId} property={property} />;
  return error ? <Failed error={error} onRetry={reload} /> : <Page title={t`Property`}>{null}</Page>;
}

interface Typed extends Address, PlaceType {
  nickname: string;
  county: string;
  bedrooms: string;
  bathrooms: string;
  squareFeet: string;
  yearBuilt: string;
  purchasedOn: string;
  purchasePrice: string;
  landSharePercent: string;
  inServiceOn: string;
  notes: string;
}

const text = (value: string | number | null) => (value === null ? '' : String(value));

function typedFrom(property: PropertyWithOwners): Typed {
  const { street, city, state, zip, kind, building } = property;
  return {
    street,
    city,
    state,
    zip,
    kind,
    building,
    nickname: text(property.nickname),
    county: text(property.county),
    bedrooms: text(property.bedrooms),
    bathrooms: text(property.bathrooms),
    squareFeet: text(property.squareFeet),
    yearBuilt: text(property.yearBuilt),
    purchasedOn: text(property.purchasedOn),
    purchasePrice: text(property.purchasePrice),
    landSharePercent: text(property.landSharePercent),
    inServiceOn: text(property.inServiceOn),
    notes: text(property.notes),
  };
}

const textOrNull = (typed: string) => typed.trim() || null;
const numberOrNull = (typed: string) => (typed.trim() === '' ? null : Number(typed));

function toFields({ street, city, state, zip, kind, building, ...typed }: Typed) {
  const purchasePrice = readAmount(typed.purchasePrice);
  if (typed.purchasePrice.trim() && purchasePrice === null) {
    throw new ApiError('invalid_input', t`Write the price like 285000.`);
  }
  return {
    street,
    city,
    state,
    zip,
    kind,
    building,
    nickname: textOrNull(typed.nickname),
    county: textOrNull(typed.county),
    bedrooms: numberOrNull(typed.bedrooms),
    bathrooms: numberOrNull(typed.bathrooms),
    squareFeet: numberOrNull(typed.squareFeet),
    yearBuilt: numberOrNull(typed.yearBuilt),
    purchasedOn: textOrNull(typed.purchasedOn),
    purchasePrice,
    landSharePercent: numberOrNull(typed.landSharePercent),
    inServiceOn: textOrNull(typed.inServiceOn),
    notes: textOrNull(typed.notes),
  };
}

interface TypeInto {
  value: string;
  onChange: (event: { target: { value: string } }) => void;
}

interface LandFieldsProps {
  landShare: TypeInto;
  inServiceOn: TypeInto;
  onWorkOut: (percent: string) => void;
}

/** What the building's depreciation needs, apart from the price. */
function LandFields({ landShare, inServiceOn, onWorkOut }: LandFieldsProps) {
  const [county, setCounty] = useState({ land: '', building: '' });
  const type = (part: Partial<typeof county>) => {
    const next = { ...county, ...part };
    setCounty(next);
    const land = readAmount(next.land);
    const building = readAmount(next.building);
    if (land === null || building === null) return;
    const percent = landSharePercent(toCents(land), toCents(building));
    if (percent !== null) onWorkOut(String(percent));
  };
  return (
    <div>
      <div className="form-row">
        <Field
          label={t`Land’s part of the price, %`}
          hint={t`Land doesn’t wear out, so it’s never depreciated.`}
        >
          {(ids) => <input {...ids} {...landShare} type="number" min={0} max={100} step={0.01} />}
        </Field>
        <Field label={t`Ready to rent on`} hint={t`Leave it blank if that was the day you bought it.`}>
          {(ids) => <input {...ids} {...inServiceOn} type="date" />}
        </Field>
      </div>
      <details className="more after">
        <summary>{t`Work out the land from the county’s values`}</summary>
        <div className="form-row">
          <Field label={t`Land value`}>
            {(ids) => (
              <input
                {...ids}
                inputMode="decimal"
                value={county.land}
                onChange={(event) => type({ land: event.target.value })}
              />
            )}
          </Field>
          <Field label={t`Building value`} hint={t`Counties also say improvements.`}>
            {(ids) => (
              <input
                {...ids}
                inputMode="decimal"
                value={county.building}
                onChange={(event) => type({ building: event.target.value })}
              />
            )}
          </Field>
        </div>
      </details>
    </div>
  );
}

function EditProperty({ property }: { property: PropertyWithOwners }) {
  const { id: propertyId } = property;
  const { canWrite, isAdmin } = useRole(property.clusterId);
  const navigate = useNavigate();
  const [typed, setTyped] = useState(() => typedFrom(property));
  const [house, setHouse] = useState(() => houseOf(property));
  const [units, setUnits] = useState(() => property.units.map(typedUnit));
  const here = `/properties/${propertyId}`;
  const save = useAction(async () => {
    await op('update_property', { propertyId, ...toFields(typed), house });
    if (units.length > 0) {
      await op('set_units', {
        propertyId,
        units: units.map((unit) => ({
          ...unitFields(unit),
          ...(unit.unitId === null ? {} : { unitId: unit.unitId }),
        })),
      });
    }
    navigate(here);
  });
  const submit = (event: FormEvent) => {
    event.preventDefault();
    void save.run();
  };
  const typeInto = (part: Exclude<keyof Typed, keyof Address | keyof PlaceType>) => ({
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
        <p>{t`You can see this property, but not change it.`}</p>
      </Page>
    );
  }
  return (
    <Page title={t`Edit ${nameOf(property)}`} back={{ to: here, label: t`Back to it` }} house={house} isAwake>
      <form onSubmit={submit}>
        <div className="form split">
          <div className="form">
            <AddressFields value={typed} onChange={setTyped} />
            <TypeFields value={typed} onChange={(type) => setTyped((all) => ({ ...all, ...type }))} />
            {units.length === 0 ? (
              <button
                type="button"
                className="text-button"
                onClick={() => setUnits(usualUnitNames(2).map(emptyUnit))}
              >{t`It has more than one rental`}</button>
            ) : (
              <UnitsEditor
                units={units}
                onChange={setUnits}
                removeSaved={(unit) =>
                  isAdmin && (
                    <Confirm
                      label={t`Remove`}
                      isQuiet
                      question={t`Remove ${unitWords(unit.name)}?`}
                      yes={t`Remove it`}
                      onYes={async () => {
                        await op('delete_unit', { unitId: unit.unitId });
                        setUnits((all) => all.filter((one) => one.key !== unit.key));
                      }}
                    >{t`Its records stay with the property, but no longer say which unit they were for.`}</Confirm>
                  )
                }
              />
            )}
            <Field label={t`Nickname`} hint={t`Shown instead of the address.`}>
              {(ids) => <input {...ids} {...typeInto('nickname')} maxLength={100} />}
            </Field>
            {units.length === 0 && (
              <div className="form-row">
                <Field label={t`Bedrooms`}>
                  {(ids) => (
                    <input {...ids} {...typeInto('bedrooms')} type="number" min={0} max={1000} step="any" />
                  )}
                </Field>
                <Field label={t`Bathrooms`}>
                  {(ids) => (
                    <input {...ids} {...typeInto('bathrooms')} type="number" min={0} max={1000} step={0.25} />
                  )}
                </Field>
              </div>
            )}
            <div className="form-row">
              <Field label={units.length === 0 ? t`Square feet` : t`Square feet in all`}>
                {(ids) => <input {...ids} {...typeInto('squareFeet')} type="number" min={1} />}
              </Field>
              <Field label={t`Year built`}>
                {(ids) => <input {...ids} {...typeInto('yearBuilt')} type="number" min={1900} max={2200} />}
              </Field>
            </div>
            <div className="form-row">
              <Field label={t`Bought on`}>
                {(ids) => <input {...ids} {...typeInto('purchasedOn')} type="date" />}
              </Field>
              <Field label={t`Price paid`}>
                {(ids) => <input {...ids} {...typeInto('purchasePrice')} inputMode="decimal" />}
              </Field>
            </div>
            <LandFields
              landShare={typeInto('landSharePercent')}
              inServiceOn={typeInto('inServiceOn')}
              onWorkOut={(landSharePercent) => setTyped((all) => ({ ...all, landSharePercent }))}
            />
            <Field label={t`County`}>
              {(ids) => <input {...ids} {...typeInto('county')} maxLength={100} />}
            </Field>
            <Field label={t`Notes`}>
              {(ids) => <textarea {...ids} {...typeInto('notes')} maxLength={5000} />}
            </Field>
          </div>
          <div className="form">
            <HousePicker house={house} onChange={setHouse} />
            <SayToAi
              text={t`Look at this photo of the front of ${property.street}. In ypuf, set how its house looks: the closest style, and the real colors of the walls, roof, and door in daylight.`}
            >{t`Or give your AI a photo of it and say:`}</SayToAi>
          </div>
        </div>
        <div className="save-bar">
          <button type="submit" className="button" disabled={save.isBusy}>
            {save.isBusy ? t`Saving…` : t`Save`}
          </button>
          <Problem error={save.error} />
        </div>
      </form>
      <OwnerShares property={property} />
      {isAdmin && (
        <Section title={t`Delete it`}>
          <p>{t`Sold it? Download everything from Settings first, then delete it here.`}</p>
          <Confirm
            label={t`Delete ${nameOf(property)}`}
            question={t`Delete ${nameOf(property)}?`}
            yes={t`Delete it all`}
            onYes={async () => {
              await op('delete_property', { propertyId });
              navigate('/properties', { replace: true });
            }}
          >{tx`Its ${expenses?.count ? plural(expenses.count, 'expense') : t`records`}, bills, receipts, photos, and papers go with it, for good. Save signed leases first, because the law wants some of them kept for years.`}</Confirm>
        </Section>
      )}
    </Page>
  );
}
