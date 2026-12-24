import { type FormEvent, useState } from 'react';
import { useNavigate, useSearchParams } from 'react-router';
import type { House } from '../../shared/house.ts';
import { hasRoom, useAccount, useWritableClusters } from '../account.tsx';
import { op } from '../api.ts';
import { useAction } from '../data.ts';
import { guessHouse } from '../street/paint.ts';
import { useSky } from '../street/SkyProvider.tsx';
import { type Address, AddressFields } from '../ui/AddressFields.tsx';
import { Field, Problem } from '../ui/Field.tsx';
import { HousePicker } from '../ui/HousePicker.tsx';
import { MoreRoom } from '../ui/MoreRoom.tsx';
import { Page } from '../ui/Shell.tsx';
import { type PlaceType, TypeFields } from '../ui/TypeFields.tsx';
import { UnitsEditor } from '../ui/UnitsEditor.tsx';
import { type TypedUnit, unitFields, unitsFor } from '../units.ts';

export function NewPropertyPage() {
  const account = useAccount();
  if (!hasRoom(account)) return <StreetIsFull contactEmail={account.contactEmail} />;
  return <NewProperty />;
}

function StreetIsFull({ contactEmail }: { contactEmail: string | null }) {
  return (
    <Page title="Your street is full" back={{ to: '/', label: 'Home' }}>
      <p>
        You’ve used every property that comes with your account. <MoreRoom contactEmail={contactEmail} />
      </p>
    </Page>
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
  const [type, setType] = useState<PlaceType>({ kind: 'single_family', building: 'house' });
  const [units, setUnits] = useState<TypedUnit[]>([]);
  const [seed] = useState(() => crypto.randomUUID());
  const [ownChoice, setOwnChoice] = useState<House | null>(null);
  const house = ownChoice ?? guessHouse(type.building ?? type.kind, seed);

  const add = useAction(async () => {
    await op('create_property', { clusterId, ...address, ...type, units: units.map(unitFields), house });
    standAt(address.state, address.zip);
    navigate('/');
  });
  const submit = (event: FormEvent) => {
    event.preventDefault();
    void add.run();
  };
  return (
    <Page
      title={address.street || 'New property'}
      subtitle={address.city && `${address.city}, ${address.state} ${address.zip}`}
      back={{ to: '/', label: 'Home' }}
      house={house}
      isAwake
    >
      <form className="form" onSubmit={submit}>
        <div className="form split">
          <div className="form">
            <AddressFields value={address} onChange={setAddress} />
            <TypeFields
              value={type}
              onChange={(chosen) => {
                setType(chosen);
                if (chosen.building !== type.building) setUnits(unitsFor(chosen.building, units));
              }}
            />
            {units.length > 0 && <UnitsEditor units={units} onChange={setUnits} />}
            {clusters.length > 1 && (
              <Field label="Cluster" hint="Everyone in the cluster will see it.">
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
            {add.isBusy ? 'Building…' : 'Put it on the street'}
          </button>
        </div>
      </form>
    </Page>
  );
}
