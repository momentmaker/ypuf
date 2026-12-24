import { type FormEvent, useMemo, useState } from 'react';
import { useNavigate, useSearchParams } from 'react-router';
import { BUILDING_IDS, BUILDINGS, type Building } from '../../shared/buildings.ts';
import type { House } from '../../shared/house.ts';
import { COUNTIES, PARCEL_BUILDINGS, type PublicHome } from '../../shared/taxes.ts';
import { t } from '../../shared/translate.ts';
import { hasRoom, useAccount, useWritableClusters } from '../account.tsx';
import { op } from '../api.ts';
import { useAction, useRead } from '../data.ts';
import { tx } from '../rich.tsx';
import { guessHouse } from '../street/paint.ts';
import { useSky } from '../street/SkyProvider.tsx';
import { type Address, AddressFields } from '../ui/AddressFields.tsx';
import { Field, Problem } from '../ui/Field.tsx';
import { HousePicker } from '../ui/HousePicker.tsx';
import { Icon } from '../ui/Icon.tsx';
import { MoreRoom } from '../ui/MoreRoom.tsx';
import { Page } from '../ui/Shell.tsx';
import { type PlaceType, TypeFields } from '../ui/TypeFields.tsx';
import { UnitsEditor } from '../ui/UnitsEditor.tsx';
import { useSettled } from '../ui/useSettled.ts';
import { type TypedUnit, unitFields, unitsFor } from '../units.ts';

export function NewPropertyPage() {
  const account = useAccount();
  if (!hasRoom(account)) return <StreetIsFull contactEmail={account.contactEmail} />;
  return <NewProperty />;
}

function StreetIsFull({ contactEmail }: { contactEmail: string | null }) {
  return (
    <Page title={t`Your street is full`} back={{ to: '/', label: t`Home` }}>
      <p>
        {t`You’ve used every property that comes with your account.`} <MoreRoom contactEmail={contactEmail} />
      </p>
    </Page>
  );
}

const FULL_ZIP = /^\d{5}(-\d{4})?$/;
const A_STREET = /^\d+\S*\s+\S{2,}/;

/** What the county knows about an address, once enough of it is typed. */
function useCountyRecord({ street, zip }: Address): PublicHome | undefined {
  const [asked = '', near = ''] = useSettled(`${street.trim()}|${zip.trim()}`).split('|');
  const isEnough = A_STREET.test(asked) && FULL_ZIP.test(near);
  const { data } = useRead('look_up_address', isEnough ? { street: asked, zip: near } : null);
  return data?.[0];
}

/** What a county calls a building, when that isn't one of ours. */
const NEAREST: Partial<Record<PublicHome['building'], Building>> = { three_or_more: 'triplex' };

function typeOf(record: PublicHome | undefined): PlaceType {
  const known = record && (NEAREST[record.building] ?? BUILDING_IDS.find((id) => id === record.building));
  const building = known ?? 'house';
  return { kind: BUILDINGS[building].kind, building };
}

function RecordFound({ record }: { record: PublicHome }) {
  const { county, building, livingArea, yearBuilt } = record;
  const facts = [
    PARCEL_BUILDINGS[building].toLowerCase(),
    t`${livingArea.toLocaleString('en-US')} square feet`,
    ...(yearBuilt === null ? [] : [t`built in ${yearBuilt}`]),
  ];
  return (
    <p className="county-found" role="status">
      <Icon name="check" />
      <span>{tx`${COUNTIES[county].name} County has it: ${facts.join(t`, `)}. We filled that in.`}</span>
    </p>
  );
}

function NewProperty() {
  const { place, standAt } = useSky();
  const navigate = useNavigate();
  const clusters = useWritableClusters();
  /** What someone typed on the page that checks an address without an account. */
  const [known] = useSearchParams();
  const [clusterId, setClusterId] = useState(clusters[0]?.id ?? '');
  const [address, setAddress] = useState<Address>({
    street: known.get('street') ?? '',
    city: known.get('city') ?? '',
    state: known.get('state') ?? place.state,
    zip: known.get('zip') ?? '',
  });
  const record = useCountyRecord(address);
  const [ownType, setOwnType] = useState<PlaceType | null>(null);
  const type = ownType ?? typeOf(record);
  const [ownUnits, setOwnUnits] = useState<TypedUnit[] | null>(null);
  const usualUnits = useMemo(() => unitsFor(type.building, []), [type.building]);
  const units = ownUnits ?? usualUnits;
  const [seed] = useState(() => crypto.randomUUID());
  const [ownChoice, setOwnChoice] = useState<House | null>(null);
  const facts = record && { yearBuilt: record.yearBuilt, squareFeet: record.livingArea };
  const house = ownChoice ?? guessHouse(type.building ?? type.kind, seed, facts);

  const add = useAction(async () => {
    await op('create_property', {
      clusterId,
      ...address,
      ...type,
      units: units.map(unitFields),
      house,
      ...(record && {
        county: COUNTIES[record.county].name,
        squareFeet: record.livingArea,
        yearBuilt: record.yearBuilt,
      }),
    });
    standAt(address.state, address.zip);
    navigate('/');
  });
  const submit = (event: FormEvent) => {
    event.preventDefault();
    void add.run();
  };
  return (
    <Page
      title={address.street || t`New property`}
      subtitle={address.city && `${address.city}, ${address.state} ${address.zip}`}
      back={{ to: '/', label: t`Home` }}
      house={house}
      isAwake
    >
      <form className="form" onSubmit={submit}>
        <div className="form split">
          <div className="form">
            <AddressFields value={address} onChange={setAddress} />
            {record && <RecordFound record={record} />}
            <TypeFields
              value={type}
              onChange={(chosen) => {
                setOwnType(chosen);
                if (chosen.building !== type.building) setOwnUnits(unitsFor(chosen.building, units));
              }}
            />
            {units.length > 0 && <UnitsEditor units={units} onChange={setOwnUnits} />}
            {clusters.length > 1 && (
              <Field label={t`Cluster`} hint={t`Everyone in the cluster will see it.`}>
                {(ids) => (
                  <select {...ids} value={clusterId} onChange={(event) => setClusterId(event.target.value)}>
                    {clusters.map((cluster) => (
                      <option key={cluster.id} value={cluster.id}>
                        {cluster.name}
                      </option>
                    ))}
                  </select>
                )}
              </Field>
            )}
          </div>
          <HousePicker house={house} onChange={setOwnChoice} />
        </div>
        <Problem error={add.error} />
        <div className="form-actions">
          <button type="submit" className="button" disabled={add.isBusy}>
            {add.isBusy ? t`Building…` : t`Put it on the street`}
          </button>
        </div>
      </form>
    </Page>
  );
}
