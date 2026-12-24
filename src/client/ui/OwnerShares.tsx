import { type FormEvent, useState } from 'react';
import { OWNER_KINDS, type OwnerKind, type PropertyWithOwners } from '../../shared/records.ts';
import { t } from '../../shared/translate.ts';
import { op } from '../api.ts';
import { useAction, useRead } from '../data.ts';
import { tx } from '../rich.tsx';
import { Field, Problem } from './Field.tsx';
import { Section } from './Section.tsx';

export const OWNER_KIND_NAMES: Record<OwnerKind, string> = {
  person: t`Person`,
  llc: 'LLC',
  partnership: t`Partnership`,
  corporation: t`Corporation`,
  trust: t`Trust`,
};

const NEW_OWNER = 'new';

interface Share {
  ownerId: string;
  name: string;
  percent: number;
}

/** Who is on the deed. This is not who can sign in. */
export function OwnerShares({ property }: { property: PropertyWithOwners }) {
  const { id: propertyId, clusterId, owners: shares } = property;
  const { data: owners } = useRead('list_owners', { clusterId });
  const [isAdding, setAdding] = useState(false);
  const left = Math.round((100 - shares.reduce((sum, { percent }) => sum + percent, 0)) * 100) / 100;

  const save = useAction((next: Share[]) =>
    op('set_property_owners', {
      propertyId,
      owners: next.map(({ ownerId, percent }) => ({ ownerId, percent })),
    }),
  );
  return (
    <Section
      title={t`Owners`}
      action={
        !isAdding &&
        left > 0 && (
          <button
            type="button"
            className="text-button"
            onClick={() => setAdding(true)}
          >{t`Add an owner`}</button>
        )
      }
    >
      {shares.length === 0 && !isAdding && (
        <p className="nothing">{t`The people or companies on the deed, and how much each one owns.`}</p>
      )}
      <ul className="rows">
        {shares.map((share) => (
          <li key={share.ownerId} className="row">
            <span className="grow">
              <span className="name">{share.name}</span>
              <span className="soft">{OWNER_KIND_NAMES[share.kind]}</span>
            </span>
            <span className="number">{share.percent}%</span>
            <span className="row-actions">
              <button
                type="button"
                className="text-button quiet"
                disabled={save.isBusy}
                onClick={() => save.run(shares.filter((one) => one !== share))}
                aria-label={t`Take ${share.name} off this property`}
              >{t`Take off`}</button>
            </span>
          </li>
        ))}
      </ul>
      {shares.length > 0 && left > 0 && <p className="soft">{tx`${left}% has no owner yet.`}</p>}
      <Problem error={save.error} />
      {isAdding && (
        <AddOwner
          clusterId={clusterId}
          choices={owners?.filter(({ id }) => !shares.some(({ ownerId }) => ownerId === id)) ?? []}
          left={left}
          onAdd={(share) => save.run([...shares, share])}
          onClose={() => setAdding(false)}
        />
      )}
    </Section>
  );
}

interface AddOwnerProps {
  clusterId: string;
  choices: { id: string; name: string }[];
  left: number;
  onAdd: (share: Share) => Promise<boolean>;
  onClose: () => void;
}

function AddOwner({ clusterId, choices, left, onAdd, onClose }: AddOwnerProps) {
  const [choice, setChoice] = useState(choices[0]?.id ?? NEW_OWNER);
  const [name, setName] = useState('');
  const [kind, setKind] = useState<OwnerKind>('person');
  const [percent, setPercent] = useState(String(left));
  const add = useAction(async () => {
    let ownerId = choice;
    if (choice === NEW_OWNER) {
      ownerId = (await op('create_owner', { clusterId, name, kind })).id;
      setChoice(ownerId);
    }
    if (await onAdd({ ownerId, name, percent: Number(percent) })) onClose();
  });
  const submit = (event: FormEvent) => {
    event.preventDefault();
    void add.run();
  };
  return (
    <form className="inline-form" onSubmit={submit}>
      {choices.length > 0 && (
        <Field label={t`Owner`}>
          {(ids) => (
            <select {...ids} value={choice} onChange={(event) => setChoice(event.target.value)}>
              {choices.map((owner) => (
                <option key={owner.id} value={owner.id}>
                  {owner.name}
                </option>
              ))}
              <option value={NEW_OWNER}>{t`Someone new`}</option>
            </select>
          )}
        </Field>
      )}
      {choice === NEW_OWNER && (
        <>
          <Field label={t`Name on the deed`}>
            {(ids) => (
              <input
                {...ids}
                required
                maxLength={200}
                value={name}
                onChange={(event) => setName(event.target.value)}
              />
            )}
          </Field>
          <Field label={t`Kind`}>
            {(ids) => (
              <select {...ids} value={kind} onChange={(event) => setKind(event.target.value as OwnerKind)}>
                {OWNER_KINDS.map((one) => (
                  <option key={one} value={one}>
                    {OWNER_KIND_NAMES[one]}
                  </option>
                ))}
              </select>
            )}
          </Field>
        </>
      )}
      <Field label={t`Owns, in percent`}>
        {(ids) => (
          <input
            {...ids}
            type="number"
            required
            min={0.01}
            max={left}
            step={0.01}
            value={percent}
            onChange={(event) => setPercent(event.target.value)}
          />
        )}
      </Field>
      <div className="form-actions">
        <button type="submit" className="button" disabled={add.isBusy}>
          {add.isBusy ? t`Adding…` : t`Add`}
        </button>
        <button type="button" className="text-button" onClick={onClose}>{t`Cancel`}</button>
      </div>
      <Problem error={add.error} />
    </form>
  );
}
