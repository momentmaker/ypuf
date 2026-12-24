import { type FormEvent, useState } from 'react';
import { useNavigate } from 'react-router';
import type { House } from '../../shared/house.ts';
import { hasRoom, useAccount, useWritableClusters } from '../account.tsx';
import { op } from '../api.ts';
import { useAction } from '../data.ts';
import { guessHouse } from '../street/paint.ts';
import { useSky } from '../street/SkyProvider.tsx';
import { type Address, AddressFields } from '../ui/AddressFields.tsx';
import { Field, Problem } from '../ui/Field.tsx';
import { HousePicker } from '../ui/HousePicker.tsx';
import { Page } from '../ui/Shell.tsx';

export function NewPropertyPage() {
  const account = useAccount();
  if (!hasRoom(account)) return <StreetIsFull contactEmail={account.contactEmail} />;
  return <NewProperty />;
}

function StreetIsFull({ contactEmail }: { contactEmail: string | null }) {
  return (
    <Page title="Your street is full" back={{ to: '/', label: 'Home' }}>
      <p>
        You’ve used every property that comes with your account.{' '}
        {contactEmail ? (
          <>
            Write to <a href={`mailto:${contactEmail}?subject=More%20properties`}>{contactEmail}</a> and we’ll
            make room.
          </>
        ) : (
          'Ask whoever runs this site for more.'
        )}
      </p>
    </Page>
  );
}

function NewProperty() {
  const { place, standAt } = useSky();
  const navigate = useNavigate();
  const clusters = useWritableClusters();
  const [clusterId, setClusterId] = useState(clusters[0]?.id ?? '');
  const [address, setAddress] = useState<Address>({
    street: '',
    city: '',
    state: place.state,
    zip: '',
    kind: 'single_family',
  });
  const [seed] = useState(() => crypto.randomUUID());
  const [ownChoice, setOwnChoice] = useState<House | null>(null);
  const house = ownChoice ?? guessHouse(address.kind, seed);

  const add = useAction(async () => {
    await op('create_property', { clusterId, ...address, house });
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
