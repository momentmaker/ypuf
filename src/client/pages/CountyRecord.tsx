import { type FormEvent, useState } from 'react';
import { wholeDollars } from '../../shared/packet.ts';
import { readable } from '../../shared/street.ts';
import { COUNTIES, type CountyHome, PARCEL_BUILDINGS, type PropertyTaxes } from '../../shared/taxes.ts';
import { useRole } from '../account.tsx';
import { op } from '../api.ts';
import { useAction } from '../data.ts';
import { Field, Problem } from '../ui/Field.tsx';
import { Section } from '../ui/Section.tsx';
import './taxes.css';
import { t } from '../../shared/translate.ts';
import { tx } from '../rich.tsx';

const ACCOUNT_NUMBER = /^[RMPN]?\d+$/i;

export const homePlace = ({ address, city, zip }: Pick<CountyHome, 'address' | 'city' | 'zip'>): string =>
  [readable(address), city && readable(city), zip].filter(Boolean).join(t`, `);

export function homeFacts({
  building,
  livingArea,
  yearBuilt,
  marketValue,
}: Pick<CountyHome, 'building' | 'livingArea' | 'yearBuilt' | 'marketValue'>): string {
  return [
    PARCEL_BUILDINGS[building],
    t`${livingArea.toLocaleString('en-US')} sq ft`,
    yearBuilt && t`built ${yearBuilt}`,
    wholeDollars(marketValue),
  ]
    .filter(Boolean)
    .join(t`, `);
}

/** Which home this is in the county's records, and a way to say it's another one. */
export function CountyRecord({ taxes, isOpen = false }: { taxes: PropertyTaxes; isOpen?: boolean }) {
  const { propertyId, clusterId, match, choices, case: taxCase } = taxes;
  const { canWrite } = useRole(clusterId);
  const [isLooking, setLooking] = useState(isOpen);
  const [found, setFound] = useState<CountyHome[] | null>(choices.length > 0 ? choices : null);
  const home = taxCase?.home;

  const choose = useAction(async (record: { county: string; account: string } | null) => {
    await op('link_county_record', { propertyId, record });
    setLooking(isOpen);
  });
  const search = useAction(async (typed: string, zip: string) => {
    const question = ACCOUNT_NUMBER.test(typed) ? { account: typed } : { street: typed, ...(zip && { zip }) };
    setFound(await op<CountyHome[]>('find_county_record', { propertyId, ...question }));
  });

  return (
    <Section
      title={t`In the county’s records`}
      action={
        canWrite &&
        !isLooking && (
          <button
            type="button"
            className="text-button"
            onClick={() => setLooking(true)}
          >{t`Not this one?`}</button>
        )
      }
    >
      {home && (
        <p>
          {readable(home.address)}
          <span className="soft under">
            {tx`${COUNTIES[home.county].name} County account ${home.account}. ${homeFacts(home)}`}
          </span>
        </p>
      )}
      {isLooking && canWrite && (
        <>
          <SearchForm onSearch={(typed, zip) => search.run(typed, zip)} isBusy={search.isBusy} />
          <Problem error={search.error ?? choose.error} />
          {found?.length === 0 && (
            <p className="nothing">{t`Nothing like that. Try the account number on your tax bill or notice.`}</p>
          )}
          {found && found.length > 0 && (
            <ul className="rows">
              {found.map((one) => (
                <li key={`${one.county} ${one.account}`} className="row">
                  <span className="grow">
                    <span className="name">{homePlace(one)}</span>
                    <span className="soft">{homeFacts(one)}</span>
                  </span>
                  <button
                    type="button"
                    className="text-button"
                    disabled={choose.isBusy}
                    aria-label={t`This is mine: ${readable(one.address)}`}
                    onClick={() => choose.run({ county: one.county, account: one.account })}
                  >{t`This is mine`}</button>
                </li>
              ))}
            </ul>
          )}
          <p className="form-actions after">
            {match === 'chosen' && (
              <button
                type="button"
                className="text-button"
                onClick={() => choose.run(null)}
              >{t`Go by the address again`}</button>
            )}
            {!isOpen && (
              <button
                type="button"
                className="text-button"
                onClick={() => setLooking(false)}
              >{t`Cancel`}</button>
            )}
          </p>
        </>
      )}
    </Section>
  );
}

interface SearchFormProps {
  isBusy: boolean;
  onSearch: (typed: string, zip: string) => void;
}

function SearchForm({ isBusy, onSearch }: SearchFormProps) {
  const [typed, setTyped] = useState('');
  const [zip, setZip] = useState('');
  const submit = (event: FormEvent) => {
    event.preventDefault();
    onSearch(typed.trim(), zip.trim());
  };
  return (
    <form className="inline-form" onSubmit={submit}>
      <Field label={t`Address or account number`} className="wide">
        {(ids) => (
          <input
            {...ids}
            required
            maxLength={200}
            value={typed}
            onChange={(event) => setTyped(event.target.value)}
          />
        )}
      </Field>
      <Field label={t`ZIP code, if it’s another one`}>
        {(ids) => (
          <input
            {...ids}
            inputMode="numeric"
            pattern="\d{5}"
            title={t`Five numbers, such as 78664`}
            value={zip}
            onChange={(event) => setZip(event.target.value)}
          />
        )}
      </Field>
      <div className="form-actions">
        <button type="submit" className="button" disabled={isBusy}>
          {isBusy ? t`Looking…` : t`Look it up`}
        </button>
      </div>
    </form>
  );
}
