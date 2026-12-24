import { type FormEvent, useEffect, useRef, useState } from 'react';
import { Link, useLocation } from 'react-router';
import { REAL_URL } from '../../shared/demo.ts';
import { localDate } from '../../shared/format.ts';
import { headlineOf, signUpPath, standingOf, whatItMeans } from '../../shared/public-answer.ts';
import type { PublicAnswer, PublicCheck, PublicHome } from '../../shared/taxes.ts';
import { checkAddress } from '../api.ts';
import { useAction } from '../data.ts';
import { useSite } from '../site.tsx';
import { Backdrop, Say } from '../street/Backdrop.tsx';
import { Problem } from '../ui/Field.tsx';
import { LanguageSwitch } from '../ui/LanguageSwitch.tsx';
import { useDocumentTitle } from '../ui/Shell.tsx';
import { TellMe } from '../ui/TellMe.tsx';
import { homeFacts, homePlace } from './CountyRecord.tsx';
import { Neighbors } from './Neighbors.tsx';
import './sign-in.css';
import './check.css';
import { t } from '../../shared/translate.ts';
import { tx } from '../rich.tsx';

/** For anyone, without an account: is this home valued higher than homes like it? */
export function CheckPage() {
  const site = useSite();
  const [result, setResult] = useState<PublicCheck | null>(null);
  const check = useAction(async (question: Parameters<typeof checkAddress>[0]) => {
    setResult(await checkAddress(question));
  });
  useDocumentTitle(t`Is your property tax too high?`);
  const linked = homeInLink(useLocation().hash);
  const hasStarted = useRef(false);
  useEffect(() => {
    if (!linked || hasStarted.current) return;
    hasStarted.current = true;
    void check.run(linked);
  }, [linked, check.run]);
  const startOver = () => {
    check.clearError();
    setResult(null);
  };
  return (
    <Backdrop className="sign-in check-page">
      <header className="top-bar on-sky">
        <Link to="/" className="name">{t`ypuf`}</Link>
        {site && (
          <Link to="/sign-in" className="come-in">
            {site.isDemo ? t`Open the demo` : t`Sign in`}
          </Link>
        )}
        <LanguageSwitch />
      </header>
      <main>
        <Say isLive>
          {result === null && <Ask onAsk={check.run} isBusy={check.isBusy} />}
          {result?.kind === 'answer' && <Answer answer={result.answer} onAgain={startOver} />}
          {result?.kind === 'choose' && (
            <Choose homes={result.homes} onChoose={check.run} isBusy={check.isBusy} onAgain={startOver} />
          )}
          {result?.kind === 'not_found' && (
            <Sorry
              title={t`Can’t find it.`}
              onAgain={startOver}
            >{t`We looked in Travis and Williamson counties, Texas. Try the address the way your tax bill has it.`}</Sorry>
          )}
          {result?.kind === 'no_data' && (
            <Sorry title={t`Not today.`} onAgain={startOver}>{t`This ypuf has no county records yet.`}</Sorry>
          )}
          <Problem error={check.error} />
        </Say>
        <Neighbors />
      </main>
    </Backdrop>
  );
}

/** A link can name a home, such as #travis/123456. The part after # stays out of server logs. */
function homeInLink(hash: string): { county: string; account: string } | null {
  const [, county, account] = /^#([a-z]+)\/(\w+)$/.exec(hash) ?? [];
  return county && account ? { county, account } : null;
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
      <h1>{t`Is your property tax too high?`}</h1>
      <p>{t`We’ll hold your home up against ones just like it, with the county’s own numbers. Free, no account. Travis and Williamson counties, Texas, for now.`}</p>
      <form onSubmit={submit}>
        <label className="street-field">
          <span className="unseen">{t`Street address`}</span>
          <input
            className="input"
            name="street"
            autoComplete="address-line1"
            placeholder={t`123 Main St`}
            required
            maxLength={200}
            value={street}
            onChange={(event) => setStreet(event.target.value)}
          />
        </label>
        <label className="zip-field">
          <span className="unseen">{t`ZIP code`}</span>
          <input
            className="input"
            name="zip"
            autoComplete="postal-code"
            inputMode="numeric"
            pattern="\d{5}(-\d{4})?"
            title={t`Five numbers, such as 78664`}
            placeholder={t`ZIP code`}
            required
            value={zip}
            onChange={(event) => setZip(event.target.value)}
          />
        </label>
        <button type="submit" className="button" disabled={isBusy}>
          {isBusy ? t`Looking…` : t`Check it`}
        </button>
      </form>
    </>
  );
}

/** New values come out in April, and people protest them until the middle of May. */
const tellMeWords = (today: string): string =>
  ['04', '05'].includes(today.slice(5, 7)) ? t`Tell me next April` : t`Tell me in April`;

function Answer({ answer, onAgain }: { answer: PublicAnswer; onAgain: () => void }) {
  const { home, verdict } = answer;
  const site = useSite();
  const today = localDate(new Date());
  const [isAsking, setAsking] = useState(site?.isOpeningSoon ?? false);
  const [askedFrom, setAskedFrom] = useState<string | null>(null);
  if (askedFrom !== null) return <CheckEmail email={askedFrom} onAgain={onAgain} />;
  const again = <button type="button" onClick={onAgain}>{t`Check another`}</button>;
  return (
    <>
      <h1>{headlineOf(answer)}</h1>
      <p>{standingOf(answer)}</p>
      <p>{whatItMeans(answer, today)}</p>
      {isAsking ? (
        <>
          <TellMe
            home={home}
            label={tellMeWords(today)}
            onAsked={setAskedFrom}
          >{t`One email when the new values are out. Then we forget your address.`}</TellMe>
          <p>{again}</p>
        </>
      ) : (
        <p className="next">
          <Link to={signUpPath(home)} className="button">
            {verdict === 'protest' ? t`Get the case and the letter` : t`Let ypuf watch it for me`}
          </Link>
          {site?.isDemo && (
            <a href={`${REAL_URL}/check#${home.county}/${home.account}`}>{tellMeWords(today)}</a>
          )}
          {site?.isOpen && !site.isDemo && (
            <button type="button" onClick={() => setAsking(true)}>
              {tellMeWords(today)}
            </button>
          )}
          {again}
        </p>
      )}
      {verdict === 'protest' && (
        <p className="small">
          {tx`${!isAsking && t`It’s free. `}Savings are estimates at $2 for each $100 of value.`}
        </p>
      )}
    </>
  );
}

function CheckEmail({ email, onAgain }: { email: string; onAgain: () => void }) {
  return (
    <>
      <h1>{t`Check your email.`}</h1>
      <p>{tx`We sent a link to ${email}. Click it, and you’re on the list. Asking about more homes? One click covers them all.`}</p>
      <p className="next">
        <button type="button" className="button" onClick={onAgain}>{t`Check another home`}</button>
      </p>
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
      <h1>{t`Which one?`}</h1>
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
        <button type="button" onClick={onAgain}>{t`None of these`}</button>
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
        <button type="button" onClick={onAgain}>{t`Try again`}</button>
      </p>
    </>
  );
}
