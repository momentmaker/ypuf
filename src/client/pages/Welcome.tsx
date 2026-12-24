import { type MouseEvent, type ReactNode, useState } from 'react';
import { Link, useLocation, useNavigate } from 'react-router';
import { DEMO_ASKS, DEMO_URL, type DemoAskId, REAL_URL, type Site } from '../../shared/demo.ts';
import type { ApiError } from '../api.ts';
import { useAction } from '../data.ts';
import { openDemo } from '../demo/open.ts';
import { useSite } from '../site.tsx';
import { Backdrop, Say } from '../street/Backdrop.tsx';
import { AgentAddress } from '../ui/CopyText.tsx';
import { Problem } from '../ui/Field.tsx';
import { Icon, LitWindow } from '../ui/Icon.tsx';
import { PolicyLinks } from '../ui/PolicyLinks.tsx';
import { useDocumentTitle } from '../ui/Shell.tsx';
import { TellMe } from '../ui/TellMe.tsx';
import { LightsOut } from './LightsOut.tsx';
import { Neighbors } from './Neighbors.tsx';
import './welcome.css';

const NAME = 'your property, unf*ed';
const OWN_PATH = '/welcome';

interface Door {
  isDemo: boolean;
  isOpeningSoon: boolean;
  /** Where the visitor was headed when they landed here. */
  next: string;
  go: (to: string) => void;
  isBusy: boolean;
  error: ApiError | null;
}

/** The first thing a stranger sees: what ypuf is for, and a way into the demo from everywhere. */
export function WelcomePage() {
  const site = useSite();
  const { pathname, search } = useLocation();
  const navigate = useNavigate();
  useDocumentTitle('ypuf');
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
    <div className="welcome">
      <Hero door={door} />
      <main className="work">
        <OneAsk door={door} />
        <Everything door={door} />
        <Yours site={site} />
      </main>
      <Goodnight door={door} />
    </div>
  );
}

/** Leads into the demo. Opens it first when this visitor hasn't yet. */
function DemoLink({ door, to, children }: { door: Door; to: string; children: ReactNode }) {
  if (!door.isDemo) return <a href={DEMO_URL + to}>{children}</a>;
  const open = (event: MouseEvent) => {
    if (event.metaKey || event.ctrlKey || event.shiftKey) return;
    event.preventDefault();
    if (!door.isBusy) door.go(to);
  };
  return (
    <Link to={to} onClick={open}>
      {children}
    </Link>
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

const PARTS: { name: string; about: string; to: string }[] = [
  {
    name: 'Your week',
    about: 'What came in, what went out, what’s open, and what your AI did. In your email on Monday morning.',
    to: '/report',
  },
  {
    name: 'Your year',
    about:
      'A picture of your street with every light out, and what you got done. No addresses, so show it around.',
    to: '/year',
  },
  {
    name: 'Rent',
    about:
      'Who paid, who’s late, and a kind reminder ready to send. Drop in a bank file and it finds the payments.',
    to: '/rent',
  },
  {
    name: 'Repairs',
    about:
      'Tenants scan a sticker to report a problem, photo and all. It also knows trash day and the Wi-Fi, so they don’t have to text you.',
    to: '/repairs',
  },
  {
    name: 'Fair prices',
    about: 'Hold a quote up against what other landlords nearby paid for the same job.',
    to: '/repairs',
  },
  {
    name: 'Expenses',
    about: 'Snap a receipt and call it whatever you like. It lands on the right line of the tax form.',
    to: '/expenses',
  },
  {
    name: 'Bills',
    about:
      'Mortgage, insurance, and lawn care fill themselves in. Every loan payment splits into interest and principal.',
    to: '/bills',
  },
  {
    name: 'Tax time',
    about: 'Your year laid out like Schedule E, depreciation included, with anything odd pointed out.',
    to: '/tax-time',
  },
  {
    name: 'Property tax',
    about: 'Is the county charging you too much? See the homes that say so, and get the protest letter.',
    to: '/taxes',
  },
  {
    name: 'Listings',
    about: 'An ad that reads well, stays clear of fair housing trouble, and is ready for Zillow.',
    to: '/listings',
  },
  {
    name: 'Leases and deadlines',
    about: 'Deposits, renewals, and notices, with the Texas rules and how many days you have left.',
    to: '/rent',
  },
  {
    name: 'Every kind of place',
    about:
      'Houses, condos, townhouses, and fourplexes with a door for each unit. Owned by you, your LLC, or both.',
    to: '/properties',
  },
];

function Everything({ door }: { door: Door }) {
  return (
    <section>
      <h2>Everything you’d pay a manager for.</h2>
      <ul className="manager-parts">
        {PARTS.map(({ name, about, to }) => (
          <li key={name}>
            <DemoLink door={door} to={to}>
              <span className="manager-part">{name}</span>
              <span className="manager-does">{about}</span>
              <Icon name="forward" />
            </DemoLink>
          </li>
        ))}
      </ul>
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
          <dd>Claude, ChatGPT, or any AI that takes connectors. It works in ypuf the way you do.</dd>
        </div>
        <div>
          <dt>You have the last word</dt>
          <dd>
            It asks before it books a repair, writes to a tenant, or deletes a record. Write a house rule, and
            the small things go ahead. It never touches your money.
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
    <Backdrop className="welcome-hero goodnight">
      <Say>
        <h2>Then the evening is yours.</h2>
        <WayIn door={door} />
      </Say>
      <Neighbors isAsleep />
    </Backdrop>
  );
}
