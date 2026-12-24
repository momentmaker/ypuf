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
import { PolicyLinks } from '../ui/PolicyLinks.tsx';
import { useDocumentTitle } from '../ui/Shell.tsx';
import { TellMe } from '../ui/TellMe.tsx';
import { DemoLink, type Door } from './DemoLink.tsx';
import { LightsOut } from './LightsOut.tsx';
import { Neighbors } from './Neighbors.tsx';
import { Walk } from './Walk.tsx';
import './welcome.css';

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
      <TellMe home={null} label="Tell me" onAsked={setAskedFrom}>
        One email, the day ypuf opens. Then we forget your address. Until then, there’s{' '}
        <a href={DEMO_URL}>the demo</a>.
      </TellMe>
    );
  }
  return (
    <>
      <a href={DEMO_URL} className="button">
        Look around the demo
      </a>
      {askedFrom === null ? (
        <p className="small-print">
          Made-up rentals, no sign-up. ypuf opens for yours soon.{' '}
          <button type="button" onClick={() => setAsking(true)}>
            Tell me when
          </button>
        </p>
      ) : (
        <p className="small-print" role="status">
          Check your email. We sent a link to {askedFrom}. Click it, and you’re on the list.
        </p>
      )}
    </>
  );
}

function WayIn({ door }: { door: Door }) {
  if (door.isOpeningSoon) return <SoonWayIn />;
  if (!door.isDemo) {
    return (
      <>
        <Link to="/sign-in" className="button">
          Add your first rental
        </Link>
        <p className="small-print">
          Free for up to 3 rentals. Or <a href={DEMO_URL}>look around the demo</a> first.
        </p>
      </>
    );
  }
  return (
    <>
      <button type="button" className="button" disabled={door.isBusy} onClick={() => door.go(door.next)}>
        {door.isBusy ? 'Turning on the lights…' : 'Open the demo'}
      </button>
      <p className="small-print">Made-up rentals. No email, no sign-up.</p>
      <Problem error={door.error} />
    </>
  );
}

function Hero({ door }: { door: Door }) {
  return (
    <Backdrop className="welcome-hero">
      <header className="top-bar on-sky">
        <span className="name">ypuf</span>
        <Link to="/check" className="come-in">
          Property tax too high?
        </Link>
        {!door.isDemo && (
          <Link to="/sign-in" className="come-in">
            Sign in
          </Link>
        )}
      </header>
      <Say>
        <h1>{NAME}</h1>
        <p>
          For landlords who do it all themselves. Rent, repairs, receipts, and taxes in one place, and your
          own AI does the busywork.
        </p>
        <WayIn door={door} />
      </Say>
      <LightsOut />
      <CatOnLawn />
    </Backdrop>
  );
}

const SINK_STEPS = [
  'Read Priya’s report and photo',
  'Found the plumber you use',
  'Booked them, because your house rules allow it',
  'Wrote the message to Priya',
];

const OTHER_ASKS: DemoAskId[] = ['county', 'bank', 'rules', 'deposit', 'quote', 'taxes'];

function OneAsk({ door }: { door: Door }) {
  return (
    <section className="one-ask">
      <figure>
        <img
          src="/demo/sink-leak.jpg"
          alt="Water under a kitchen sink, with a bucket catching the drip"
          width={1200}
          height={800}
        />
        <figcaption>
          Priya scanned the sticker inside her cabinet, and this showed up in your repairs.
        </figcaption>
      </figure>
      <div>
        <h2>“{DEMO_ASKS.sink}”</h2>
        <p>That’s all you have to say. Your AI does the rest right in ypuf:</p>
        <ul className="ask-steps">
          {SINK_STEPS.map((step) => (
            <li key={step}>
              <Icon name="check" />
              {step}
            </li>
          ))}
          <li className="your-turn">
            <LitWindow />
            Waits for your yes before it writes to a tenant
          </li>
        </ul>
        <p className="watch">
          <DemoLink door={door} to="/?ask=sink">
            Watch it happen
          </DemoLink>
        </p>
      </div>
      <div className="other-asks">
        <h3>Or try one of these</h3>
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
            <h3>Or ask it anything, with your own AI</h3>
            <p>
              Add this address to Claude, ChatGPT, or any AI that takes connectors. It gets the same made-up
              rentals to look after for a day.
            </p>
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
      <h2>Yours to keep.</h2>
      <dl>
        <div>
          <dt>Bring your own AI</dt>
          <dd>
            Claude, ChatGPT, or any AI that takes connectors. It works in ypuf the way you do, and it never
            touches your money.
          </dd>
        </div>
        <div>
          <dt>Leave whenever you like</dt>
          <dd>One button gives you every record as spreadsheets, and every receipt and photo as it was.</dd>
        </div>
        {sourceUrl && (
          <div>
            <dt>Free and open source</dt>
            <dd>
              Anyone may <a href={sourceUrl}>read the code</a>, change it, or run a copy that’s theirs alone.
            </dd>
          </div>
        )}
      </dl>
      {isDemo && (
        <p className="ask-us">
          Want it for your own rentals? That’s <a href={REAL_URL}>ypuf.com</a>.
        </p>
      )}
      {!isDemo && contactEmail && (
        <p className="ask-us">
          Want it for your own rentals? Write to <a href={`mailto:${contactEmail}`}>{contactEmail}</a>.
        </p>
      )}
      <PolicyLinks />
    </section>
  );
}

function Goodnight({ door }: { door: Door }) {
  return (
    <Backdrop className="welcome-hero goodnight asleep">
      <Say>
        <h2>Lights out.</h2>
        <p>The rest of the evening is yours.</p>
        <WayIn door={door} />
      </Say>
      <Neighbors isAsleep />
      <CatOnLawn />
    </Backdrop>
  );
}
