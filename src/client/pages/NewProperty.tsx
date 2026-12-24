import { type FormEvent, useState } from 'react';
import { useNavigate } from 'react-router';
import type { House } from '../../shared/house.ts';
import { PROPERTY_KINDS, type PropertyKind } from '../../shared/records.ts';
import { hasRoom, useAccount, useWritableClusters } from '../account.tsx';
import { op } from '../api.ts';
import { useAction } from '../data.ts';
import { guessHouse } from '../street/paint.ts';
import { useSky } from '../street/SkyProvider.tsx';
import { STATES } from '../street/sky.ts';
import { Field, Problem } from '../ui/Field.tsx';
import { HousePicker } from '../ui/HousePicker.tsx';
import { Page } from '../ui/Shell.tsx';

export const KIND_NAMES: Record<PropertyKind, string> = {
  single_family: 'House, condo, or townhouse',
  multi_family: 'Duplex or apartments',
  short_term: 'Short-term rental',
  commercial: 'Shop or office',
  land: 'Land',
  other: 'Something else',
};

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
  const [address, setAddress] = useState({ street: '', city: '', state: place.state, zip: '' });
  const [kind, setKind] = useState<PropertyKind>('single_family');
  const [seed] = useState(() => crypto.randomUUID());
  const [ownChoice, setOwnChoice] = useState<House | null>(null);
  const house = ownChoice ?? guessHouse(kind, seed);

  const add = useAction(async () => {
    await op('create_property', { clusterId, ...address, kind, house });
    standAt(address.state, address.zip);
    navigate('/');
  });
  const submit = (event: FormEvent) => {
    event.preventDefault();
    void add.run();
  };
  const typeInto = (part: keyof typeof address) => ({
    value: address[part],
    onChange: (event: { target: { value: string } }) =>
      setAddress((all) => ({ ...all, [part]: event.target.value })),
  });

  return (
    <Page
      title={address.street || 'New property'}
      subtitle={address.city && `${address.city}, ${address.state} ${address.zip}`}
      back={{ to: '/', label: 'Home' }}
      house={house}
      isAwake
    >
      <form className="form split" onSubmit={submit}>
        <div className="form">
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
              <select {...ids} value={kind} onChange={(event) => setKind(event.target.value as PropertyKind)}>
                {PROPERTY_KINDS.map((one) => (
                  <option key={one} value={one}>
                    {KIND_NAMES[one]}
                  </option>
                ))}
              </select>
            )}
          </Field>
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
          <div className="form-actions">
            <button type="submit" className="button" disabled={add.isBusy}>
              {add.isBusy ? 'Building…' : 'Put it on the street'}
            </button>
          </div>
          <Problem error={add.error} />
        </div>
        <HousePicker house={house} onChange={setOwnChoice} />
      </form>
    </Page>
  );
}
