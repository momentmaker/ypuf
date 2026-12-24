import { type CSSProperties, useState } from 'react';
import { Link, useLocation, useNavigate } from 'react-router';
import { DEMO_ASKS, DEMO_URL, type DemoAskId, REAL_URL, type Site } from '../../shared/demo.ts';
import { useAction } from '../data.ts';
import { openDemo } from '../demo/open.ts';
import { useSite } from '../site.tsx';
import { Backdrop, Say } from '../street/Backdrop.tsx';
import { CatOnLawn } from '../street/Lot.tsx';
import { useSky } from '../street/SkyProvider.tsx';
import { useEvening } from '../street/useEvening.ts';
import { AgentAddress } from '../ui/CopyText.tsx';
import { Problem } from '../ui/Field.tsx';
import { Icon, LitWindow } from '../ui/Icon.tsx';
import { LanguageSwitch } from '../ui/LanguageSwitch.tsx';
import { PolicyLinks } from '../ui/PolicyLinks.tsx';
import { useDocumentTitle } from '../ui/Shell.tsx';
import { TellMe } from '../ui/TellMe.tsx';
import { DemoLink, type Door } from './DemoLink.tsx';
import { LightsOut } from './LightsOut.tsx';
import { Neighbors } from './Neighbors.tsx';
import { Walk } from './Walk.tsx';
import './welcome.css';
import { t } from '../../shared/translate.ts';
import { tx } from '../rich.tsx';

const NAME = 'your property, unf*ed';
const OWN_PATH = '/welcome';

/** The first thing a stranger sees: what ypuf is for, and a way into the demo from everywhere. */
export function WelcomePage() {
  const site = useSite();
  const { pathname, search } = useLocation();
  const navigate = useNavigate();
  const { light } = useSky();
  useDocumentTitle('ypuf');
  useEvening();
  const enter = useAction(async (to: string) => {
    await openDemo();
    window.scrollTo(0, 0);
    navigate(to);
  });
  if (!site) return <Backdrop>{null}</Backdrop>;
  const door: Door = {
    isDemo: site.isDemo,
    isOpeningSoon: site.isOpeningSoon,
    next: pathname === OWN_PATH ? '/' : pathname + search,
    go: (to) => void enter.run(to),
    isBusy: enter.isBusy,
    error: enter.error,
  };
  return (
    <div
      className="welcome"
      style={{ '--ground-end': light.ground.at(-1), '--sky-top': light.sky[0] } as CSSProperties}
    >
      <Hero door={door} />
      <main className="work">
        <OneAsk door={door} />
        <Walk door={door} />
        <Yours site={site} />
      </main>
      <Goodnight door={door} />
    </div>
  );
}

/** The doors are still closed, so there's the demo, and a way to hear when they aren't. */
function SoonWayIn() {
  const [isAsking, setAsking] = useState(false);
  const [askedFrom, setAskedFrom] = useState<string | null>(null);
  if (isAsking && askedFrom === null) {
    return (
      <TellMe
        home={null}
        label={t`Tell me`}
        onAsked={setAskedFrom}
      >{tx`One email, the day ypuf opens. Then we forget your address. Until then, there’s ${<a href={DEMO_URL}>{t`the demo`}</a>}.`}</TellMe>
    );
  }
  return (
    <>
      <a href={DEMO_URL} className="button">{t`Look around the demo`}</a>
      {askedFrom === null ? (
        <p className="small-print">
          {t`Made-up rentals, no sign-up. ypuf opens for yours soon.`}{' '}
          <button type="button" onClick={() => setAsking(true)}>{t`Tell me when`}</button>
        </p>
      ) : (
        <p
          className="small-print"
          role="status"
        >{tx`Check your email. We sent a link to ${askedFrom}. Click it, and you’re on the list.`}</p>
      )}
    </>
  );
}

function WayIn({ door }: { door: Door }) {
  if (door.isOpeningSoon) return <SoonWayIn />;
  if (!door.isDemo) {
    return (
      <>
        <Link to="/sign-in" className="button">{t`Add your first rental`}</Link>
        <p className="small-print">{tx`Free for up to 3 rentals. Or ${<a href={DEMO_URL}>{t`look around the demo`}</a>} first.`}</p>
      </>
    );
  }
  return (
    <>
      <button type="button" className="button" disabled={door.isBusy} onClick={() => door.go(door.next)}>
        {door.isBusy ? t`Turning on the lights…` : t`Open the demo`}
      </button>
      <p className="small-print">{t`Made-up rentals. No email, no sign-up.`}</p>
      <Problem error={door.error} />
    </>
  );
}

function Hero({ door }: { door: Door }) {
  return (
    <Backdrop className="welcome-hero">
      <header className="top-bar on-sky">
        <span className="name">{t`ypuf`}</span>
        <Link to="/check" className="come-in">{t`Property tax too high?`}</Link>
        {!door.isDemo && <Link to="/sign-in" className="come-in">{t`Sign in`}</Link>}
        <LanguageSwitch />
      </header>
      <Say>
        <h1>{NAME}</h1>
        <p>{t`For landlords who do it all themselves. Rent, repairs, receipts, and taxes in one place, and your own AI does the busywork.`}</p>
        <WayIn door={door} />
      </Say>
      <LightsOut />
      <CatOnLawn />
    </Backdrop>
  );
}

const SINK_STEPS = [
  t`Read Priya’s report and photo`,
  t`Found the plumber you use`,
  t`Booked them, because your house rules allow it`,
  t`Wrote the message to Priya`,
];

const OTHER_ASKS: DemoAskId[] = ['county', 'bank', 'rules', 'deposit', 'quote', 'taxes'];

function OneAsk({ door }: { door: Door }) {
  return (
    <section className="one-ask">
      <figure>
        <img
          src="/demo/sink-leak.jpg"
          alt={t`Water under a kitchen sink, with a bucket catching the drip`}
          width={1200}
          height={800}
        />
        <figcaption>{t`Priya scanned the sticker inside her cabinet, and this showed up in your repairs.`}</figcaption>
      </figure>
      <div>
        <h2>“{DEMO_ASKS.sink}”</h2>
        <p>{t`That’s all you have to say. Your AI does the rest right in ypuf:`}</p>
        <ul className="ask-steps">
          {SINK_STEPS.map((step) => (
            <li key={step}>
              <Icon name="check" />
              {step}
            </li>
          ))}
          <li className="your-turn">
            <LitWindow />
            {t`Waits for your yes before it writes to a tenant`}
          </li>
        </ul>
        <p className="watch">
          <DemoLink door={door} to="/?ask=sink">{t`Watch it happen`}</DemoLink>
        </p>
      </div>
      <div className="other-asks">
        <h3>{t`Or try one of these`}</h3>
        <ul>
          {OTHER_ASKS.map((ask) => (
            <li key={ask}>
              <DemoLink door={door} to={`/?ask=${ask}`}>
                {DEMO_ASKS[ask]}
                <Icon name="forward" />
              </DemoLink>
            </li>
          ))}
        </ul>
        {door.isDemo && (
          <div className="own-ai">
            <h3>{t`Or ask it anything, with your own AI`}</h3>
            <p>{t`Add this address to Claude, ChatGPT, or any AI that takes connectors. It gets the same made-up rentals to look after for a day.`}</p>
            <AgentAddress />
          </div>
        )}
      </div>
    </section>
  );
}

function Yours({ site: { isDemo, contactEmail, sourceUrl } }: { site: Site }) {
  return (
    <section className="yours-to-keep">
      <h2>{t`Yours to keep.`}</h2>
      <dl>
        <div>
          <dt>{t`Bring your own AI`}</dt>
          <dd>{t`Claude, ChatGPT, or any AI that takes connectors. It works in ypuf the way you do, and it never touches your money.`}</dd>
        </div>
        <div>
          <dt>{t`Leave whenever you like`}</dt>
          <dd>{t`One button gives you every record as spreadsheets, and every receipt and photo as it was.`}</dd>
        </div>
        {sourceUrl && (
          <div>
            <dt>{t`Free and open source`}</dt>
            <dd>{tx`Anyone may ${<a href={sourceUrl}>{t`read the code`}</a>}, change it, or run a copy that’s theirs alone.`}</dd>
          </div>
        )}
      </dl>
      {isDemo && (
        <p className="ask-us">{tx`Want it for your own rentals? That’s ${<a href={REAL_URL}>{t`ypuf.com`}</a>}.`}</p>
      )}
      {!isDemo && contactEmail && (
        <p className="ask-us">{tx`Want it for your own rentals? Write to ${<a href={`mailto:${contactEmail}`}>{contactEmail}</a>}.`}</p>
      )}
      <PolicyLinks />
    </section>
  );
}

function Goodnight({ door }: { door: Door }) {
  return (
    <Backdrop className="welcome-hero goodnight asleep">
      <Say>
        <h2>{t`Lights out.`}</h2>
        <p>{t`The rest of the evening is yours.`}</p>
        <WayIn door={door} />
      </Say>
      <Neighbors isAsleep />
      <CatOnLawn />
    </Backdrop>
  );
}
