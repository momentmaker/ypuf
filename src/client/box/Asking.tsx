import { useState } from 'react';
import { unitWords } from '../../shared/buildings.ts';
import { CATEGORY_IDS, type CategoryId } from '../../shared/categories.ts';
import { readAmount } from '../../shared/format.ts';
import { AMOUNT_PATTERN, toCents } from '../../shared/money.ts';
import type { Cluster } from '../../shared/records.ts';
import { t } from '../../shared/translate.ts';
import { lineLabel } from '../ui/ExpenseInputs.tsx';
import { Field } from '../ui/Field.tsx';
import './box.css';
import type { Books, Picked, Where } from './heard.ts';
import type { Asks, Reading } from './understand.ts';

interface Option {
  where: Where;
  label: string;
}

const keyOf = ({ clusterId, propertyId, unitId }: Where): string =>
  [clusterId, propertyId, unitId].map((id) => id ?? '').join(' ');

/** A repair is in one unit or in the whole place. Money is for the place, or for all of them. */
function optionsFor(
  { kind, spots }: Pick<Reading, 'kind' | 'spots'>,
  books: Books,
  clusters: Cluster[],
): Option[] {
  const isRepair = kind === 'repair';
  const all = books.places.flatMap(({ clusterId, propertyId, name, units }): Option[] => {
    const whole = { where: { clusterId, propertyId, unitId: null }, label: name };
    if (!isRepair || units.length === 0) return [whole];
    return [
      { ...whole, label: t`${name}, the whole place` },
      ...units.map((unit) => ({
        where: { clusterId, propertyId, unitId: unit.id },
        label: [name, unitWords(unit.name)].join(t`, `),
      })),
    ];
  });
  if (spots.length > 0) {
    const fitting = new Set(spots.map(keyOf));
    return all.filter(({ where }) => fitting.has(keyOf(where)));
  }
  if (isRepair) return all;
  const shared = clusters.map(({ id, name }) => ({
    where: { clusterId: id, propertyId: null, unitId: null },
    label: clusters.length === 1 ? t`Shared by all` : t`Shared by all, ${name}`,
  }));
  return [...all, ...shared];
}

const ON_LINE = 'line:';

interface AskingProps {
  reading: Reading;
  books: Books;
  clusters: Cluster[];
  picked: Picked;
  onPick: (picked: Picked) => void;
}

/** Asks for what somebody's words left out, and nothing else. */
export function Asking(props: AskingProps) {
  const { asks } = props.reading;
  if (asks.length === 0) return null;
  return (
    <div className="box-asks">
      {asks.map((what) => (
        <Ask key={what} what={what} {...props} />
      ))}
    </div>
  );
}

function Ask({ what, reading, books, clusters, picked, onPick }: AskingProps & { what: Asks }) {
  const [amount, setAmount] = useState(picked.amount ?? '');
  if (what === 'where') {
    const options = optionsFor(reading, books, clusters);
    return (
      <Field label={t`Which rental?`}>
        {(ids) => (
          <select
            {...ids}
            required
            value={reading.where ? keyOf(reading.where) : ''}
            onChange={({ target: { value } }) =>
              onPick({ ...picked, where: options.find(({ where }) => keyOf(where) === value)?.where })
            }
          >
            <option value="" disabled>{t`Choose one`}</option>
            {options.map(({ where, label }) => (
              <option key={keyOf(where)} value={keyOf(where)}>
                {label}
              </option>
            ))}
          </select>
        )}
      </Field>
    );
  }
  if (what === 'purpose') {
    const { where } = reading;
    const theirs = books.names.filter(({ clusterId }) => where === null || clusterId === where.clusterId);
    const names = [...new Map(theirs.map((one) => [one.name, one])).values()];
    const { purpose } = picked;
    // Another rental can be in a group that doesn't have that name.
    const isStillThere = purpose && (purpose.name === '' || names.some(({ name }) => name === purpose.name));
    return (
      <Field label={t`What for?`}>
        {(ids) => (
          <select
            {...ids}
            required
            value={isStillThere ? purpose.name || `${ON_LINE}${purpose.category}` : ''}
            onChange={({ target: { value } }) => {
              const own = names.find(({ name }) => name === value);
              const category = own?.category ?? (value.slice(ON_LINE.length) as CategoryId);
              onPick({ ...picked, purpose: { name: own?.name ?? '', category } });
            }}
          >
            <option value="" disabled>{t`Choose one`}</option>
            {names.length > 0 && (
              <optgroup label={t`In your words`}>
                {names.map(({ name }) => (
                  <option key={name} value={name}>
                    {name}
                  </option>
                ))}
              </optgroup>
            )}
            <optgroup label={t`On the tax form`}>
              {CATEGORY_IDS.map((id) => (
                <option key={id} value={`${ON_LINE}${id}`}>
                  {lineLabel(id)}
                </option>
              ))}
            </optgroup>
          </select>
        )}
      </Field>
    );
  }
  if (what === 'amount') {
    return (
      <Field label={t`How much was it?`}>
        {(ids) => (
          <input
            {...ids}
            required
            inputMode="decimal"
            autoComplete="off"
            placeholder="0.00"
            value={amount}
            onChange={({ target: { value } }) => {
              setAmount(value);
              const read = readAmount(value);
              const isAmount = read !== null && AMOUNT_PATTERN.test(read) && toCents(read) > 0;
              onPick({ ...picked, amount: isAmount ? read : undefined });
            }}
          />
        )}
      </Field>
    );
  }
  return (
    <Field label={t`Which day?`}>
      {(ids) => (
        <input
          {...ids}
          type="date"
          required
          value={picked.on ?? ''}
          onChange={({ target: { value } }) => onPick({ ...picked, on: value || undefined })}
        />
      )}
    </Field>
  );
}
