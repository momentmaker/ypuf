import { type FormEvent, type ReactNode, useState } from 'react';
import { useParams } from 'react-router';
import { FILING } from '../../shared/filing.ts';
import { dayName, localDate } from '../../shared/format.ts';
import { perSquareFoot, wholeDollars } from '../../shared/packet.ts';
import { readable } from '../../shared/street.ts';
import {
  COUNTIES,
  type Comparable,
  type CountyHome,
  PARCEL_BUILDINGS,
  type PropertyTaxes,
  type TaxCase,
} from '../../shared/taxes.ts';
import { useRole } from '../account.tsx';
import { ApiError, op } from '../api.ts';
import { leaveTaxToLender } from '../bills.ts';
import { useAction, useRead } from '../data.ts';
import { houseOf, nameOf, useHomes } from '../properties.ts';
import {
  isWorthProtesting,
  needsFiling,
  standingWords,
  thisYearsProtest,
  verdictWords,
} from '../tax-words.ts';
import { Field, Problem } from '../ui/Field.tsx';
import { Section } from '../ui/Section.tsx';
import { Page } from '../ui/Shell.tsx';
import { Spread } from '../ui/Spread.tsx';
import { CountyRecord } from './CountyRecord.tsx';
import { Failed } from './Failed.tsx';
import { ProtestSection } from './ProtestSection.tsx';
import './taxes.css';
import { t } from '../../shared/translate.ts';
import { tx } from '../rich.tsx';

const spreadWords = (values: number[], middle: number, county: number) => ({
  yours: tx`The county says ${<strong>{wholeDollars(county)}</strong>}`,
  middle: tx`The middle of ${values.length} like it is ${<strong>{wholeDollars(middle)}</strong>}`,
  all: tx`${values.length} similar homes run from ${wholeDollars(Math.min(...values))} to ${wholeDollars(Math.max(...values))}. The middle is ${wholeDollars(middle)}, and the county says ${wholeDollars(county)} for this one.`,
});

export function TaxCasePage() {
  const { propertyId = '' } = useParams();
  const today = localDate(new Date());
  const { data: taxes, error, reload } = useRead('get_tax_case', { propertyId, today });
  const { homes } = useHomes();
  const home = homes?.find(({ id }) => id === propertyId);
  if (!taxes) {
    return error ? <Failed error={error} onRetry={reload} /> : <Page title={t`Property tax`}>{null}</Page>;
  }
  return (
    <Page
      title={nameOf(taxes)}
      subtitle={`${taxes.nickname ? `${taxes.street}, ` : ''}${taxes.city}, ${taxes.state} ${taxes.zip}`}
      back={{ to: `/taxes?cluster=${taxes.clusterId}`, label: t`Property tax` }}
      {...(home && { house: houseOf(home) })}
      isAwake={needsFiling(taxes)}
    >
      {taxes.case ? (
        <Case key={propertyId} taxes={taxes} taxCase={taxes.case} today={today} />
      ) : (
        <Unmatched taxes={taxes} today={today} />
      )}
    </Page>
  );
}

/** Who pays the tax, so that ypuf knows whether to put the bill on the list. */
function YearlyBill({ taxes }: { taxes: PropertyTaxes }) {
  const { propertyId, clusterId, lenderPays } = taxes;
  const { canWrite } = useRole(clusterId);
  const change = useAction(async () => {
    if (lenderPays) await op('set_tax_payer', { propertyId, lenderPays: false });
    else await leaveTaxToLender(clusterId, propertyId);
  });
  if (taxes.state !== 'TX') return null;
  return (
    <Section title={t`Your tax bill`}>
      <p>
        {lenderPays
          ? t`Your lender pays it out of escrow, so ypuf leaves it off your list.`
          : t`It’s due January 31. ypuf puts it on your list each fall, unless your mortgage in ypuf has escrow.`}{' '}
        {canWrite && (
          <button
            type="button"
            className="text-button in-line"
            disabled={change.isBusy}
            onClick={() => change.run()}
          >
            {lenderPays ? t`I pay it myself` : t`My lender pays`}
          </button>
        )}
      </p>
      <Problem error={change.error} />
    </Section>
  );
}

function Unmatched({ taxes, today }: { taxes: PropertyTaxes; today: string }) {
  const { title, text } = standingWords(taxes, today);
  const canLookUp = taxes.match === 'choose' || taxes.match === 'not_found';
  return (
    <>
      <p className="tax-says">{title}</p>
      <p>{text}</p>
      {canLookUp && <CountyRecord taxes={taxes} isOpen />}
      <YearlyBill taxes={taxes} />
    </>
  );
}

interface CaseProps {
  taxes: PropertyTaxes;
  taxCase: TaxCase;
  today: string;
}

function Case({ taxes, taxCase, today }: CaseProps) {
  const { home, opinion, comparables, verdict } = taxCase;
  const isSettled = thisYearsProtest(taxes)?.status === 'decided';
  const { title, text } = isSettled ? standingWords(taxes, today) : verdictWords(taxCase);
  return (
    <>
      <p className="tax-says">{title}.</p>
      <p className="verdict">
        {!isSettled &&
          t`${COUNTIES[home.county].name} County values this home at ${wholeDollars(home.marketValue)} for ${home.taxYear}. `}
        {text}
      </p>
      {opinion !== null && (
        <Spread
          values={comparables.map((other) => other.adjustedValue)}
          middle={opinion}
          yours={home.marketValue}
          needsOwner={needsFiling(taxes)}
          words={spreadWords(
            comparables.map((other) => other.adjustedValue),
            opinion,
            home.marketValue,
          )}
        />
      )}
      {taxes.hasHomestead && (
        <p className="heads-up">{t`The county still has a homestead exemption on this home. That’s only for the home you live in, so tell them if you rent it out.`}</p>
      )}
      <div className="columns tax-case">
        <div>
          <ProtestSection taxes={taxes} taxCase={taxCase} today={today} />
          {!isSettled && (verdict === 'protest' || verdict === 'small') && (
            <HowToFile home={home} isOpen={taxes.season?.isOpen ?? false} />
          )}
        </div>
        <div>
          <Numbers taxes={taxes} taxCase={taxCase} today={today} />
          <YearlyBill taxes={taxes} />
          <CountyRecord taxes={taxes} />
        </div>
      </div>
      {comparables.length > 0 && <Comparables taxCase={taxCase} />}
    </>
  );
}

function Numbers({ taxes, taxCase, today }: CaseProps) {
  const { home, opinion, savings, odds } = taxCase;
  const isCapped = home.appraisedValue < home.marketValue;
  const facts: [string, ReactNode][] = [
    [t`County value`, wholeDollars(home.marketValue)],
    ...(isCapped
      ? [[t`Taxed on`, t`${wholeDollars(home.appraisedValue)}, because of a cap`] as [string, string]]
      : []),
    ...(home.lastYearValue ? [[t`Last year`, wholeDollars(home.lastYearValue)] as [string, string]] : []),
    ...(opinion === null ? [] : [[t`Similar homes`, wholeDollars(opinion)] as [string, string]]),
  ];
  if (isWorthProtesting(taxes) && savings && odds) {
    facts.push(
      [
        t`Could save`,
        t`About ${wholeDollars(savings.usually)} a year, and ${wholeDollars(savings.ifTheyAgree)} if they agree with all of it. That’s an estimate.`,
      ],
      [
        t`Your odds`,
        t`About ${Math.round(odds.loweredPercent / 10)} in 10 owners with a gap like this got a lower value, usually by ${odds.usualCutPercent}%. That’s from ${odds.protests} protests in Williamson County in 2026, by owners without an agent who showed up.`,
      ],
    );
  }
  return (
    <Section title={t`The numbers`}>
      <dl className="facts">
        {facts.map(([label, value]) => (
          <div key={label}>
            <dt>{label}</dt>
            <dd>{value}</dd>
          </div>
        ))}
        <TaxRate taxes={taxes} />
      </dl>
      {taxes.roll && (
        <p className="hint after">
          {tx`${taxes.roll.stage === 'certified' ? t`Final` : t`First`} ${taxes.roll.taxYear} values from the ${COUNTIES[taxes.roll.county].district}, as of ${dayName(taxes.roll.asOf, today)}.`}
        </p>
      )}
    </Section>
  );
}

function TaxRate({ taxes }: { taxes: PropertyTaxes }) {
  const { propertyId, clusterId, taxRate, isUsualTaxRate } = taxes;
  const { canWrite } = useRole(clusterId);
  const [typed, setTyped] = useState<string | null>(null);
  const save = useAction(async (value: string) => {
    const rate = Number(value);
    if (value !== '' && !(rate >= 0.1 && rate <= 10)) {
      throw new ApiError('invalid_input', t`Write it like 1.98, for each $100 of value.`);
    }
    await op('set_tax_rate', { propertyId, taxRate: value === '' ? null : rate });
    setTyped(null);
  });
  const submit = (event: FormEvent) => {
    event.preventDefault();
    void save.run((typed ?? '').trim());
  };
  return (
    <div>
      <dt>{t`Tax rate`}</dt>
      <dd>
        {typed === null ? (
          tx`${`$${taxRate.toFixed(2)}`} for each $100${isUsualTaxRate && t`, which is a usual rate and not yours`}${
            canWrite && (
              <button
                type="button"
                className="text-button in-line"
                onClick={() => setTyped(isUsualTaxRate ? '' : String(taxRate))}
              >
                {isUsualTaxRate ? t`Use mine` : t`Change`}
              </button>
            )
          }`
        ) : (
          <form className="inline-form" onSubmit={submit}>
            <Field
              label={t`Your rate for each $100`}
              hint={t`Add up the rates on your tax bill. Empty goes back to the usual one.`}
            >
              {(ids) => (
                <input
                  {...ids}
                  inputMode="decimal"
                  placeholder="1.98"
                  value={typed}
                  // biome-ignore lint/a11y/noAutofocus: the person just opened this form
                  autoFocus
                  onChange={(event) => setTyped(event.target.value)}
                />
              )}
            </Field>
            <Problem error={save.error} />
            <div className="form-actions">
              <button type="submit" className="button" disabled={save.isBusy}>
                {save.isBusy ? t`Saving…` : t`Save`}
              </button>
              <button
                type="button"
                className="text-button"
                onClick={() => setTyped(null)}
              >{t`Cancel`}</button>
            </div>
          </form>
        )}
      </dd>
    </div>
  );
}

function HowToFile({ home, isOpen }: { home: CountyHome; isOpen: boolean }) {
  const { steps, phone } = FILING[home.county];
  return (
    <Section title={isOpen ? t`How to file it` : t`How to file, when it’s time`}>
      <p>{tx`You send it, not ypuf. Questions? The ${COUNTIES[home.county].district} is at ${<a href={`tel:${phone}`}>{phone}</a>}.`}</p>
      <ol className="steps filing">
        {steps.map(({ title, text, link }) => (
          <li key={title}>
            <strong>{title}</strong>
            <p>{text}</p>
            {link && (
              <a className="text-button" href={link.url} target="_blank" rel="noreferrer">
                {link.label}
              </a>
            )}
          </li>
        ))}
      </ol>
    </Section>
  );
}

function Comparables({ taxCase }: { taxCase: TaxCase }) {
  const { home, comparables, closeness, found, opinion, buildingRate } = taxCase;
  if (!closeness || opinion === null) return null;
  return (
    <Section title={t`The ${comparables.length} homes it’s compared with`}>
      <p>
        {tx`Same neighborhood in the county’s records, same kind of building (${PARCEL_BUILDINGS[home.building].toLowerCase()}), same class (${home.class || t`none given`}), within ${closeness.sizePercent}% in size and ${closeness.years} years in age. ${
          found > comparables.length
            ? t`${found} homes fit, and these are the nearest in size.`
            : t`Every home that fits is here, whether it helps you or not.`
        }`}
      </p>
      <table className="sheet comparables">
        <thead>
          <tr>
            <th scope="col">{t`Address`}</th>
            <th scope="col" className="number">{t`Size`}</th>
            <th scope="col" className="number">{t`Built`}</th>
            <th scope="col" className="number">{t`County value`}</th>
            <th scope="col" className="number">{t`Building, a sq ft`}</th>
            <th scope="col" className="number">{t`Made like yours`}</th>
          </tr>
        </thead>
        <tbody>
          <HomeRow home={{ ...home, buildingRate, adjustedValue: home.marketValue }} isYours />
          {comparables.map((other) => (
            <HomeRow key={other.account} home={other} />
          ))}
        </tbody>
        <tfoot>
          <tr className="sum">
            <th scope="row">{t`The middle one`}</th>
            <td colSpan={5} className="number">
              {wholeDollars(opinion)}
            </td>
          </tr>
        </tfoot>
      </table>
      <details className="more">
        <summary>{t`How each one is made like yours`}</summary>
        <p>{tx`No two homes are the same size on the same land. So we take what the county puts on a square foot of the other building, times your ${home.livingArea.toLocaleString('en-US')} square feet, plus your own land at ${wholeDollars(home.landValue)}. For the first home here, that’s ${comparables[0] && perSquareFoot(comparables[0].buildingRate)} × ${home.livingArea.toLocaleString('en-US')} + ${wholeDollars(home.landValue)} = ${comparables[0] && wholeDollars(comparables[0].adjustedValue)}.`}</p>
        <p>{t`The county’s building value has everything on the lot in it, such as a garage or a pool. If one of these homes has something yours doesn’t, say so before they do.`}</p>
      </details>
    </Section>
  );
}

function HomeRow({ home, isYours = false }: { home: Comparable; isYours?: boolean }) {
  return (
    <tr className={isYours ? 'yours' : ''}>
      <th scope="row">
        {isYours ? t`Yours` : readable(home.address)}
        <span className="soft">{isYours ? readable(home.address) : home.account}</span>
      </th>
      <td className="number size">{tx`${home.livingArea.toLocaleString('en-US')} sq ft`}</td>
      <td className="number built">{home.yearBuilt}</td>
      <td className="number value">{wholeDollars(home.marketValue)}</td>
      <td className="number rate">{perSquareFoot(home.buildingRate)}</td>
      <td className="number adjusted">{wholeDollars(home.adjustedValue)}</td>
    </tr>
  );
}
