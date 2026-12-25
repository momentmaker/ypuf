import { useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router';
import { placeWords } from '../../shared/buildings.ts';
import { longDate } from '../../shared/dates.ts';
import { localDate, readAmount, wholeAmount } from '../../shared/format.ts';
import { firstNamesOf, writeLetter } from '../../shared/letters.ts';
import { AMOUNT_PATTERN, dollars, fromCents, toCents } from '../../shared/money.ts';
import type { LeaseDetail } from '../../shared/records.ts';
import {
  compareRent,
  homesLike,
  type NearbyRents,
  type RentAdvice,
  type RentVerdict,
  raiseMath,
  requestToFindRents,
  type SimilarHome,
  sizeOf,
  speedOf,
} from '../../shared/rents.ts';
import { LEASE_END_NOTICE_DAYS } from '../../shared/state-rules.ts';
import { known, plural, t } from '../../shared/translate.ts';
import { useAccount, useRole } from '../account.tsx';
import { op } from '../api.ts';
import { useAction, useRead } from '../data.ts';
import { houseOf, useHomes } from '../properties.ts';
import { tx } from '../rich.tsx';
import { SayToAi } from '../ui/CopyText.tsx';
import { Field, Problem } from '../ui/Field.tsx';
import { Section } from '../ui/Section.tsx';
import { Page } from '../ui/Shell.tsx';
import { Spread } from '../ui/Spread.tsx';
import { Failed } from './Failed.tsx';
import './new-rent.css';

const HUD_PAGE = 'https://www.huduser.gov/portal/datasets/fmr/smallarea/index.html';
const TITLE = t`The new rent`;

/** Without cents when there are none, because that's how people talk about rent. */
const money = (amount: string) => wholeAmount(amount);
const flip = (amount: string) => fromCents(-toCents(amount));
const about = (amount: string) => money(fromCents(Math.round(toCents(amount) / 100) * 100));

export function NewRentPage() {
  const { leaseId = '' } = useParams();
  const today = localDate(new Date());
  const { data: lease, error, reload } = useRead('get_lease', { leaseId, today });
  const { data: advice, error: adviceError } = useRead('compare_rent', { leaseId, today });
  const { homes } = useHomes();
  const home = homes?.find(({ id }) => id === lease?.propertyId);
  const failure = error ?? adviceError;
  if (failure && !(lease && advice)) return <Failed error={failure} onRetry={reload} />;
  return (
    <Page
      title={TITLE}
      {...(lease && { subtitle: placeWords(lease.place) })}
      back={{ to: `/leases/${leaseId}`, label: t`Lease` }}
      {...(home && { house: houseOf(home) })}
    >
      {lease && advice && <Advice lease={lease} advice={advice} today={today} />}
    </Page>
  );
}

interface AdviceProps {
  lease: LeaseDetail;
  advice: RentAdvice;
  today: string;
}

function Advice({ lease, advice, today }: AdviceProps) {
  const { canWrite } = useRole(lease.clusterId);
  const { rent, since, lastRaise, endsOn } = advice;
  const canOffer = canWrite && lease.movedOutOn === null && lease.renewedById === null;
  return (
    <>
      <p className="rent-says">
        {lease.tenants.length === 1
          ? tx`${firstNamesOf(lease.tenants)} pays ${money(rent)} a month, since ${longDate(since)}.`
          : tx`${firstNamesOf(lease.tenants)} pay ${money(rent)} a month, since ${longDate(since)}.`}
      </p>
      <p className="soft rent-before">
        {[
          lastRaise && t`Before that, it was ${money(lastRaise.before)}.`,
          endsOn === null ? t`The lease goes from month to month.` : t`The lease ends ${longDate(endsOn)}.`,
        ]
          .filter(Boolean)
          .join(' ')}
      </p>
      <div className="columns rent-columns">
        <div>
          <Nearby lease={lease} advice={advice} canWrite={canWrite} />
        </div>
        <div>
          <WentUp advice={advice} />
          {canOffer && <PickANumber lease={lease} advice={advice} today={today} />}
        </div>
      </div>
    </>
  );
}

const VERDICTS: Record<RentVerdict, (rent: string) => string> = {
  below: (rent) => t`At ${rent}, yours is below that.`,
  inside: (rent) => t`At ${rent}, yours is right among them.`,
  above: (rent) => t`At ${rent}, yours is above that.`,
};

interface NearbyProps {
  lease: LeaseDetail;
  advice: RentAdvice;
  canWrite: boolean;
}

function Nearby({ lease, advice, canWrite }: NearbyProps) {
  const { nearby, rent, bedrooms } = advice;
  return (
    <Section title={t`What others ask nearby`}>
      {nearby && nearby.homes.length === 0 && (
        <p>{t`RentCast found nothing like it for rent around here lately.`}</p>
      )}
      {nearby?.range && (
        <p className="rent-range">
          {tx`Similar homes ask ${<strong key="range">{t`${money(nearby.range.low)} to ${money(nearby.range.high)}`}</strong>}. ${VERDICTS[compareRent(rent, nearby.range)](money(rent))}`}
        </p>
      )}
      {nearby && <Speed homes={nearby.homes} />}
      {nearby && nearby.homes.length > 0 && <Homes nearby={nearby} />}
      <Government advice={advice} />
      {bedrooms === null && (
        <p className="after">
          {tx`ypuf doesn’t know how many bedrooms it has. ${<Link key="edit" to={`/properties/${lease.propertyId}/edit`}>{t`Fill that in`}</Link>}, and it can compare a lot better.`}
        </p>
      )}
      {canWrite && <LookUp leaseId={lease.id} advice={advice} />}
    </Section>
  );
}

/** What the days on the market say about a price, when there's enough to tell. */
function Speed({ homes }: { homes: SimilarHome[] }) {
  const speed = speedOf(homes);
  if (!speed) return null;
  return (
    <p className="after">
      {tx`The ones that went within 3 weeks asked about ${money(speed.fast)}. The ones that took longer than 6 weeks asked about ${money(speed.slow)}.`}
    </p>
  );
}

const SHOWN_AT_FIRST = 6;

function Homes({ nearby: { homes, lookedUpOn } }: { nearby: NearbyRents }) {
  const rest = homes.slice(SHOWN_AT_FIRST);
  return (
    <>
      <ul className="rows after">
        {homes.slice(0, SHOWN_AT_FIRST).map((home) => (
          <Home key={`${home.address} ${home.listedOn}`} home={home} />
        ))}
      </ul>
      {rest.length > 0 && (
        <details className="more">
          <summary>{t`${plural(rest.length, 'more home', 'more homes')}`}</summary>
          <ul className="rows">
            {rest.map((home) => (
              <Home key={`${home.address} ${home.listedOn}`} home={home} />
            ))}
          </ul>
        </details>
      )}
      <p className="soft after">
        {t`From RentCast, looked up ${longDate(lookedUpOn)}. This is what owners asked for. What tenants signed for can be a little less.`}
      </p>
    </>
  );
}

function Home({ home }: { home: SimilarHome }) {
  const { address, rent, miles } = home;
  const facts = [...sizeOf(home), ...(miles === null ? [] : [t`${miles} miles away`])];
  return (
    <li className="row">
      <span className="grow">
        <span className="name">{address.split(',')[0]}</span>
        <span className="soft">{facts.join(t`, `)}</span>
        {timeWords(home) && <span className="soft">{timeWords(home)}</span>}
      </span>
      <span className="number">{money(rent)}</span>
    </li>
  );
}

function timeWords({ days, isGone }: SimilarHome): string | null {
  if (days === null) return null;
  return isGone ? t`Gone after ${plural(days, 'day')}` : t`Still up after ${plural(days, 'day')}`;
}

function Government({ advice: { government } }: { advice: RentAdvice }) {
  if (!government) return null;
  const { rent, bedrooms, year } = government;
  const link = (
    <a key="hud" href={HUD_PAGE} target="_blank" rel="noreferrer">
      {t`government’s fair rent`}
    </a>
  );
  return (
    <p className="after">
      {bedrooms === 0
        ? tx`The ${link} for a studio in this ZIP code was ${money(rent)} in ${year}. That’s with utilities, and about 4 in 10 homes rent for less.`
        : tx`The ${link} for ${plural(bedrooms, 'bedroom')} in this ZIP code was ${money(rent)} in ${year}. That’s with utilities, and about 4 in 10 homes rent for less.`}
    </p>
  );
}

function LookUp({ leaseId, advice }: { leaseId: string; advice: RentAdvice }) {
  const { lookup, lookupFrom, nearby } = advice;
  const look = useAction(() => op('look_up_rents', { leaseId }));
  if (lookupFrom !== null) {
    return (
      <p className="soft after">
        {t`From ${longDate(lookupFrom)}, you can look up what others ask. That’s ${LEASE_END_NOTICE_DAYS} days before the lease ends.`}
      </p>
    );
  }
  if (lookup === 'off') {
    return (
      <div className="after-list">
        <SayToAi text={requestToFindRents(advice)}>{t`Have your AI look for you:`}</SayToAi>
      </div>
    );
  }
  if (lookup === 'used_up') {
    return (
      <div className="after-list">
        <p>{t`ypuf can’t look up any more rents for now. Try again in a few weeks.`}</p>
        <SayToAi text={requestToFindRents(advice)}>{t`Or have your AI look for you:`}</SayToAi>
      </div>
    );
  }
  if (lookup !== 'ready') return null;
  return (
    <div className="after">
      <button
        type="button"
        className={nearby ? 'button quiet' : 'button'}
        disabled={look.isBusy}
        onClick={() => look.run()}
      >
        {look.isBusy ? t`Looking…` : nearby ? t`Look again` : t`See what others ask`}
      </button>
      <p className="hint">{t`This sends the address, the rooms, and the size to RentCast. Never your name or your tenants’.`}</p>
      <Problem error={look.error} />
    </div>
  );
}

function WentUp({ advice: { billChanges, billsUpPerMonth } }: { advice: RentAdvice }) {
  if (!billChanges.some(({ perYear }) => toCents(perYear) > 0)) {
    return (
      <Section title={t`What went up for you`}>
        <p>{t`None of your repeating bills cost more than a year ago.`}</p>
      </Section>
    );
  }
  const isMore = toCents(billsUpPerMonth) > 0;
  const aMonth = (
    <strong key="month">{t`${about(isMore ? billsUpPerMonth : flip(billsUpPerMonth))} a month`}</strong>
  );
  return (
    <Section title={t`What went up for you`}>
      <p>
        {isMore
          ? tx`Your bills for this rental went up ${aMonth} in the last year.`
          : tx`Some went up, but all together your bills for this rental are ${aMonth} lower than a year ago.`}
      </p>
      <ul className="rows after">
        {billChanges.map(({ billId, title, before, now }) => (
          <li key={billId} className="row">
            <span className="grow name">{known(title)}</span>
            <span className="number soft">{t`${dollars(before)}, now ${dollars(now)}`}</span>
          </li>
        ))}
      </ul>
    </Section>
  );
}

const roundTo5 = (cents: number) => fromCents(Math.round(cents / 500) * 500);

/** A few numbers to start from, with what each one means. */
function startsFor({ rent, billsUpPerMonth, nearby }: RentAdvice): { label: string; rent: string }[] {
  const covered = roundTo5(toCents(rent) + toCents(billsUpPerMonth));
  return [
    { label: t`Keep the rent`, rent },
    ...(toCents(billsUpPerMonth) > 0 ? [{ label: t`Cover your bills`, rent: covered }] : []),
    ...(nearby?.range ? [{ label: t`Ask what others ask`, rent: nearby.range.middle }] : []),
  ];
}

function PickANumber({ lease, advice, today }: AdviceProps) {
  const { user } = useAccount();
  const navigate = useNavigate();
  const [typed, setTyped] = useState(advice.rent);
  const amount = readAmount(typed);
  const newRent = amount !== null && AMOUNT_PATTERN.test(amount) && toCents(amount) > 0 ? amount : null;
  const write = useAction(async () => {
    if (newRent === null) return;
    const about = { lease, sender: user.name || user.email, today, newRent };
    await op('draft_message', { leaseId: lease.id, ...writeLetter('renewal', about) });
    navigate(`/leases/${lease.id}#messages`);
  });
  return (
    <Section title={t`Pick a number`}>
      <ul className="rent-starts">
        {startsFor(advice).map((start) => (
          <li key={start.label}>
            <button type="button" className="text-button" onClick={() => setTyped(start.rent)}>
              {t`${start.label}: ${money(start.rent)}`}
            </button>
          </li>
        ))}
      </ul>
      <Field label={t`New rent a month`}>
        {(ids) => (
          <input
            {...ids}
            className="amount"
            inputMode="decimal"
            value={typed}
            onChange={(event) => setTyped(event.target.value)}
          />
        )}
      </Field>
      {newRent !== null && <AmongOthers advice={advice} newRent={newRent} />}
      <div role="status">{newRent !== null && <WhatItMeans rent={advice.rent} newRent={newRent} />}</div>
      <div className="form-actions after">
        <button
          type="button"
          className="button"
          disabled={newRent === null || write.isBusy}
          onClick={() => write.run()}
        >
          {write.isBusy ? t`Writing…` : t`Write the offer`}
        </button>
        {newRent !== null && (
          <Link
            className="text-button"
            to={`/leases/${lease.id}?rent=${newRent}`}
          >{t`They said yes, renew it`}</Link>
        )}
      </div>
      <p className="hint">{t`You read it before it goes out.`}</p>
      {newRent !== null && (
        <p className="after">
          {tx`Both sides agree? ${<Link to={`/papers/renewal?cluster=${lease.clusterId}&lease=${lease.id}&rent=${newRent}`}>{t`Print the renewal to sign`}</Link>}.`}
        </p>
      )}
      <Problem error={write.error} />
    </Section>
  );
}

const inDollars = (amount: string) => toCents(amount) / 100;

/** Where the number lands among what others ask. It slides along while someone types. */
function AmongOthers({ advice: { nearby, bedrooms }, newRent }: { advice: RentAdvice; newRent: string }) {
  if (!nearby?.range) return null;
  const values = homesLike(nearby.homes, bedrooms).map(({ rent }) => inDollars(rent));
  const [lowest, highest] = [Math.min(...values), Math.max(...values)];
  const { middle } = nearby.range;
  return (
    <Spread
      values={values}
      middle={inDollars(middle)}
      // Half a number, such as 24 on the way to 2450, would squeeze everything else together.
      yours={Math.min(Math.max(inDollars(newRent), lowest * 0.8), highest * 1.2)}
      needsOwner={false}
      words={{
        yours: tx`You’d ask ${<strong key="yours">{money(newRent)}</strong>}`,
        middle: tx`The middle is ${<strong key="middle">{money(middle)}</strong>}`,
        all: t`${values.length} similar homes ask from ${money(fromCents(lowest * 100))} to ${money(fromCents(highest * 100))}. The middle is ${money(middle)}.`,
      }}
    />
  );
}

function WhatItMeans({ rent, newRent }: { rent: string; newRent: string }) {
  const { perMonth, perYear, percent, monthsToEarnBack } = raiseMath(rent, newRent);
  const cents = toCents(perMonth);
  if (cents === 0) return <p className="after">{t`The same as now.`}</p>;
  if (cents < 0) {
    return (
      <p className="after">{tx`${money(fromCents(-cents))} less a month, which is ${money(fromCents(-toCents(perYear)))} a year.`}</p>
    );
  }
  return (
    <>
      <p className="after">
        {tx`${money(perMonth)} more a month is ${percent}% more, and ${money(perYear)} a year.`}
      </p>
      {monthsToEarnBack !== null && (
        <p>
          {tx`If they move out over it, one empty month costs you ${money(rent)}. It would take ${plural(monthsToEarnBack, 'month')} to earn that back.`}
        </p>
      )}
    </>
  );
}
