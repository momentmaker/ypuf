import { type RefObject, useEffect, useRef, useState } from 'react';
import type { House } from '../../shared/house.ts';
import type { Outside } from '../../shared/outside.ts';
import { HouseOnLot } from '../street/Lot.tsx';
import { useSky } from '../street/SkyProvider.tsx';
import { DemoLink, type Door } from './DemoLink.tsx';
import './walk.css';
import { t } from '../../shared/translate.ts';

interface Stop {
  name: string;
  about: string;
  to: string;
  house: House;
  needs: string;
  /** Null when the last word is the owner's, so the light stays on. */
  handled: string | null;
  /** What it leaves outside. */
  outside?: Outside[];
}

/** Everything ypuf does, as houses along a street. The lights go out from the first to the last. */
const STOPS: Stop[] = [
  {
    name: t`Rent`,
    about: t`Who paid, who’s late, and a kind reminder ready to send. Drop in a bank file, and it finds the payments.`,
    to: '/rent',
    house: {
      style: 'ranch',
      walls: '#e2cfa8',
      roof: '#75594c',
      door: '#2f7f86',
      trees: 'oak',
      siding: 'brick',
    },
    needs: t`Who paid?`,
    handled: t`All in the books`,
  },
  {
    name: t`Repairs`,
    about: t`Tenants scan a sticker to report a problem, photo and all. It also knows trash day and the Wi-Fi.`,
    to: '/repairs',
    house: { style: 'bungalow', walls: '#9fba9a', roof: '#5f4c46', door: '#e0a63a', trees: 'oak' },
    needs: t`The sink leaks`,
    handled: t`The plumber’s here`,
    outside: [{ kind: 'visit', who: null, arrival: null }],
  },
  {
    name: t`Fair prices`,
    about: t`Hold a quote up against what other landlords nearby paid for the same job.`,
    to: '/repairs',
    house: {
      style: 'shop',
      walls: '#c9a98a',
      roof: '#4b423d',
      door: '#2f5f4a',
      trees: 'none',
      siding: 'brick',
    },
    needs: t`Is $1,780 too much?`,
    handled: t`No, that’s fair`,
  },
  {
    name: t`Expenses`,
    about: t`Snap a receipt and call it whatever you like. It lands on the right line of the tax form.`,
    to: '/expenses',
    house: { style: 'farmhouse', walls: '#f4f0e6', roof: '#4a5868', door: '#c5533c', trees: 'oak' },
    needs: t`A pile of receipts`,
    handled: t`Filed`,
  },
  {
    name: t`Bills`,
    about: t`Mortgage, insurance, and lawn care fill themselves in. Loan payments split into interest and principal.`,
    to: '/bills',
    house: {
      style: 'townhouse',
      walls: '#a8604e',
      roof: '#3f3a40',
      door: '#28333f',
      trees: 'cypress',
      siding: 'brick',
    },
    needs: t`The mortgage again`,
    handled: t`Already in the books`,
  },
  {
    name: t`Property tax`,
    about: t`Is the county charging you too much? See the homes that say so, and get the protest letter.`,
    to: '/taxes',
    house: {
      style: 'cottage',
      walls: '#d98d78',
      roof: '#4f4a55',
      door: '#3f6f5f',
      trees: 'cypress',
      siding: 'stone',
    },
    needs: t`The county wants more`,
    handled: t`Protest letter ready`,
  },
  {
    name: t`Tax time`,
    about: t`Your year laid out like Schedule E, depreciation included, with anything odd pointed out.`,
    to: '/tax-time',
    house: { style: 'duplex', walls: '#d9cdb8', roof: '#5a4c48', door: '#8f3f36', trees: 'pine' },
    needs: t`Schedule E`,
    handled: t`Filled in`,
  },
  {
    name: t`Listings`,
    about: t`An ad that reads well, stays clear of fair housing trouble, and is ready for Zillow.`,
    to: '/listings',
    house: {
      style: 'two_story',
      walls: '#b5654a',
      roof: '#4b423d',
      door: '#28333f',
      trees: 'oak',
      siding: 'brick',
    },
    needs: t`An ad to write`,
    handled: t`The ad is up`,
    outside: [{ kind: 'sign' }],
  },
  {
    name: t`Leases and deadlines`,
    about: t`Deposits, renewals, and notices, with the Texas rules and how many days you have left.`,
    to: '/rent',
    house: { style: 'triplex', walls: '#b9c4b1', roof: '#4a4f5c', door: '#c5533c', trees: 'oak' },
    needs: t`A lease to sign`,
    handled: t`Moving day`,
    outside: [{ kind: 'moving', isIn: true }],
  },
  {
    name: t`Every kind of place`,
    about: t`Houses, condos, townhouses, and fourplexes with a door for each unit. Owned by you, your LLC, or both.`,
    to: '/properties',
    house: { style: 'fourplex', walls: '#d6c3a5', roof: '#3f5d50', door: '#c79a3a', trees: 'oak' },
    needs: t`Four doors, one roof`,
    handled: t`Each on its own page`,
  },
  {
    name: t`Hard freezes`,
    about: t`Before one, every tenant gets a message: how to keep the pipes from bursting, and where their own water shuts off.`,
    to: '/freeze',
    house: { style: 'cottage', walls: '#e8e4da', roof: '#4a5868', door: '#c5533c', trees: 'pine' },
    needs: t`19° on Friday night`,
    handled: t`Everyone knows`,
  },
  {
    name: t`Your week`,
    about: t`What came in, what went out, what’s open, and what your AI did. In your email on Monday morning.`,
    to: '/report',
    house: {
      style: 'apartments',
      walls: '#c4b5a5',
      roof: '#50555f',
      door: '#2f7f86',
      trees: 'pine',
      siding: 'smooth',
    },
    needs: t`How did it go?`,
    handled: t`In your email`,
  },
  {
    name: t`Your year`,
    about: t`Everything you got done, on a picture of your street with every light out. Show it around.`,
    to: '/year',
    house: { style: 'farmhouse', walls: '#9fba9a', roof: '#4b423d', door: '#e0a63a', trees: 'crape_myrtle' },
    needs: t`Was it worth it?`,
    handled: t`166 things handled`,
  },
  {
    name: t`The last word`,
    about: t`Your AI asks before it books a repair, writes to a tenant, or deletes anything. Write a house rule, and the small things go ahead.`,
    to: '/rules',
    house: { style: 'modern', walls: '#ece4d6', roof: '#4b423d', door: '#28333f', trees: 'oak' },
    needs: t`Needs your yes`,
    handled: null,
  },
];

/** True once the element is well into the window, and false again when it leaves the way it came. */
function useIsPassed(ref: RefObject<HTMLElement | null>): boolean {
  const [isPassed, setPassed] = useState(false);
  useEffect(() => {
    if (!ref.current) return;
    const observer = new IntersectionObserver(
      ([entry]) => {
        if (entry) setPassed(entry.isIntersecting || entry.boundingClientRect.top < 0);
      },
      { rootMargin: t`0px 0px -36% 0px`, threshold: 0.9 },
    );
    observer.observe(ref.current);
    return () => observer.disconnect();
  }, [ref]);
  return isPassed;
}

export function Walk({ door }: { door: Door }) {
  return (
    <section>
      <h2>{t`Everything you’d pay a manager for.`}</h2>
      <ul className="walk">
        {STOPS.map((stop) => (
          <OneStop key={stop.name} stop={stop} door={door} />
        ))}
      </ul>
    </section>
  );
}

function OneStop({
  stop: { name, about, to, house, needs, handled, outside },
  door,
}: {
  stop: Stop;
  door: Door;
}) {
  const ref = useRef<HTMLLIElement>(null);
  const { season } = useSky();
  const isOff = useIsPassed(ref) && handled !== null;
  return (
    <li ref={ref} className={isOff ? 'off' : ''}>
      <DemoLink door={door} to={to}>
        <HouseOnLot house={house} season={season} {...(isOff && outside && { outside })} />
        <span className="walk-words">
          <span className="walk-name">{name}</span>
          <span className="walk-about">{about}</span>
          <span className="walk-status" aria-hidden="true">
            <span className="walk-needs">{needs}</span>
            {handled && <span className="walk-handled">{handled}</span>}
          </span>
        </span>
      </DemoLink>
    </li>
  );
}
