import { type FormEvent, useState } from 'react';
import { Link } from 'react-router';
import { dayName, localDate } from '../../shared/format.ts';
import { wholeDollars } from '../../shared/packet.ts';
import { readable } from '../../shared/street.ts';
import { COUNTIES, type PublicAnswer, type PublicCheck, type PublicHome } from '../../shared/taxes.ts';
import { checkAddress } from '../api.ts';
import { useAction } from '../data.ts';
import { useSite } from '../site.tsx';
import { Backdrop, Say } from '../street/Backdrop.tsx';
import { Problem } from '../ui/Field.tsx';
import { useDocumentTitle } from '../ui/Shell.tsx';
import { homeFacts, homePlace } from './CountyRecord.tsx';
import { Neighbors } from './Neighbors.tsx';
import './sign-in.css';
import './check.css';

/** For anyone, without an account: is this home valued higher than homes like it? */
export function CheckPage() {
  const site = useSite();
  const [result, setResult] = useState<PublicCheck | null>(null);
  const check = useAction(async (question: Parameters<typeof checkAddress>[0]) => {
    setResult(await checkAddress(question));
  });
  useDocumentTitle('Is your property tax too high?');
  const startOver = () => {
    check.clearError();
    setResult(null);
  };
  return (
    <Backdrop className="sign-in check-page">
      <header className="top-bar on-sky">
        <Link to="/" className="name">
          ypuf
        </Link>
        {site && (
          <Link to="/sign-in" className="come-in">
            {site.isDemo ? 'Open the demo' : 'Sign in'}
          </Link>
        )}
      </header>
      <main>
        <Say isLive>
          {result === null && <Ask onAsk={check.run} isBusy={check.isBusy} />}
          {result?.kind === 'answer' && <Answer answer={result.answer} onAgain={startOver} />}
          {result?.kind === 'choose' && (
            <Choose homes={result.homes} onChoose={check.run} isBusy={check.isBusy} onAgain={startOver} />
          )}
          {result?.kind === 'not_found' && (
            <Sorry title="Can’t find it." onAgain={startOver}>
              We looked in Travis and Williamson counties, Texas. Try the address the way your tax bill has
              it.
            </Sorry>
          )}
          {result?.kind === 'no_data' && (
            <Sorry title="Not today." onAgain={startOver}>
              This ypuf has no county records yet.
            </Sorry>
          )}
          <Problem error={check.error} />
        </Say>
        <Neighbors />
      </main>
    </Backdrop>
  );
}

type OnAsk = (question: Parameters<typeof checkAddress>[0]) => Promise<boolean>;

function Ask({ onAsk, isBusy }: { onAsk: OnAsk; isBusy: boolean }) {
  const [street, setStreet] = useState('');
  const [zip, setZip] = useState('');
  const submit = (event: FormEvent) => {
    event.preventDefault();
    void onAsk({ street: street.trim(), zip: zip.trim() });
  };
  return (
    <>
      <h1>Is your property tax too high?</h1>
      <p>
        We’ll hold your home up against ones just like it, with the county’s own numbers. Free, no account.
        Travis and Williamson counties, Texas, for now.
      </p>
      <form onSubmit={submit}>
        <label className="street-field">
          <span className="unseen">Street address</span>
          <input
            className="input"
            name="street"
            autoComplete="address-line1"
            placeholder="123 Main St"
            required
            maxLength={200}
            value={street}
            onChange={(event) => setStreet(event.target.value)}
          />
        </label>
        <label className="zip-field">
          <span className="unseen">ZIP code</span>
          <input
            className="input"
            name="zip"
            autoComplete="postal-code"
            inputMode="numeric"
            pattern="\d{5}(-\d{4})?"
            title="Five numbers, such as 78664"
            placeholder="ZIP code"
            required
            value={zip}
            onChange={(event) => setZip(event.target.value)}
          />
        </label>
        <button type="submit" className="button" disabled={isBusy}>
          {isBusy ? 'Looking…' : 'Check it'}
        </button>
      </form>
    </>
  );
}

function headlineOf({ verdict, home, opinion }: PublicAnswer): string {
  if (verdict === 'protest') return `${wholeDollars(home.marketValue - (opinion ?? 0))} too high.`;
  return {
    small: 'Close enough.',
    capped: 'Your cap has it covered.',
    fair: 'Looks fair.',
    unknown: 'Hard to say.',
  }[verdict];
}

function whatItMeans(
  { verdict, savings, season, nextSeason, comparedWith }: PublicAnswer,
  today: string,
): string {
  const next = `the next deadline is ${dayName(nextSeason.deadline, today)}`;
  if (verdict === 'protest') {
    const saving = `Protesting could save about ${wholeDollars(savings?.usually ?? 0)} a year.`;
    return season.isOpen
      ? `${saving} The last day is ${dayName(season.deadline, today)}.`
      : `${saving} It’s too late for ${season.taxYear}, but new values come in April, and ${next}.`;
  }
  if (verdict === 'unknown') return 'There aren’t enough homes like it nearby to hold it up against.';
  if (comparedWith > 0 && verdict !== 'capped')
    return `Nothing to protest here. We’ll all look again in April, and ${next}.`;
  return 'Homes like it are lower, but a cap already keeps the tax below that.';
}

/** Takes the address along, so nobody has to type it twice. */
function signUpPath({ address, city, zip }: PublicHome): string {
  const known = new URLSearchParams({
    street: readable(address),
    city: readable(city ?? ''),
    state: 'TX',
    zip: zip ?? '',
  });
  return `/sign-in?${new URLSearchParams({ next: `/properties/new?${known}` })}`;
}

function Answer({ answer, onAgain }: { answer: PublicAnswer; onAgain: () => void }) {
  const { home, opinion, range, comparedWith, taxYear, verdict } = answer;
  const today = localDate(new Date());
  return (
    <>
      <h1>{headlineOf(answer)}</h1>
      <p>
        {COUNTIES[home.county].name} County values {readable(home.address)} at{' '}
        {wholeDollars(home.marketValue)} for {taxYear}.
        {opinion !== null &&
          range &&
          ` The middle of ${comparedWith} homes like it is ${wholeDollars(opinion)}, and they run from ${wholeDollars(range[0])} to ${wholeDollars(range[1])}.`}
      </p>
      <p>{whatItMeans(answer, today)}</p>
      <p className="next">
        <Link to={signUpPath(home)} className="button">
          {verdict === 'protest' ? 'Get the case and the letter' : 'Let ypuf watch it for me'}
        </Link>
        <button type="button" onClick={onAgain}>
          Check another
        </button>
      </p>
      {verdict === 'protest' && (
        <p className="small">It’s free. Savings are estimates at $2 for each $100 of value.</p>
      )}
    </>
  );
}

interface ChooseProps {
  homes: PublicHome[];
  onChoose: OnAsk;
  isBusy: boolean;
  onAgain: () => void;
}

function Choose({ homes, onChoose, isBusy, onAgain }: ChooseProps) {
  return (
    <>
      <h1>Which one?</h1>
      <ul className="which">
        {homes.map((home) => (
          <li key={`${home.county} ${home.account}`}>
            <button
              type="button"
              disabled={isBusy}
              onClick={() => onChoose({ county: home.county, account: home.account })}
            >
              {homePlace(home)}
              <span>{homeFacts(home)}</span>
            </button>
          </li>
        ))}
      </ul>
      <p>
        <button type="button" onClick={onAgain}>
          None of these
        </button>
      </p>
    </>
  );
}

function Sorry({ title, children, onAgain }: { title: string; children: string; onAgain: () => void }) {
  return (
    <>
      <h1>{title}</h1>
      <p>{children}</p>
      <p>
        <button type="button" onClick={onAgain}>
          Try again
        </button>
      </p>
    </>
  );
}
