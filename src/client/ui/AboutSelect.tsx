import { useSearchParams } from 'react-router';
import { placeWords, unitWords } from '../../shared/buildings.ts';
import { dayName } from '../../shared/format.ts';
import { firstNamesOf } from '../../shared/letters.ts';
import type { Property } from '../../shared/records.ts';
import { t } from '../../shared/translate.ts';
import { useRead } from '../data.ts';
import { nameOf } from '../properties.ts';

interface Choice {
  label: string;
  about: Record<string, string>;
}

/** Each unit of a building is a rental of its own. */
const rentalsAt = (property: Property): Choice[] =>
  property.units.length === 0
    ? [{ label: nameOf(property), about: { property: property.id } }]
    : property.units.map((unit) => ({
        label: `${nameOf(property)}, ${unitWords(unit.name)}`,
        about: { property: property.id, unit: unit.id },
      }));

const choiceId = (about: Record<string, string>): string => about.lease ?? about.unit ?? about.property ?? '';

/** Which lease or rental it's about. */
export function AboutSelect({ clusterId, today }: { clusterId: string; today: string }) {
  const [params, setParams] = useSearchParams();
  const { data: leases } = useRead('list_leases', { clusterId, today });
  const { data: properties } = useRead('list_properties', { clusterId });
  const tenants = leases?.map(
    (lease): Choice => ({
      // Before a renewal starts, the same people have two.
      label: [
        firstNamesOf(lease.tenants),
        placeWords(lease.place),
        lease.startsOn > today && t`starts ${dayName(lease.startsOn, today)}`,
      ]
        .filter(Boolean)
        .join(t`, `),
      about: { lease: lease.id },
    }),
  );
  const groups = [
    { label: t`Tenants`, choices: tenants ?? [] },
    { label: t`Rentals`, choices: properties?.flatMap(rentalsAt) ?? [] },
  ].filter(({ choices }) => choices.length > 0);
  // What another page sent along was about the lease it came from, so it doesn't go to the next one.
  const choose = (value: string) => {
    const chosen = groups.flatMap(({ choices }) => choices).find(({ about }) => choiceId(about) === value);
    setParams({ cluster: clusterId, ...chosen?.about }, { replace: true });
  };
  return (
    <select
      className="input"
      aria-label={t`Who and where`}
      value={choiceId(Object.fromEntries(params))}
      onChange={(event) => choose(event.target.value)}
    >
      <option value="">{t`An empty form`}</option>
      {groups.map(({ label, choices }) => (
        <optgroup key={label} label={label}>
          {choices.map(({ label: words, about }) => (
            <option key={choiceId(about)} value={choiceId(about)}>
              {words}
            </option>
          ))}
        </optgroup>
      ))}
    </select>
  );
}
