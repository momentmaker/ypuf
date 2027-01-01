import {
  type CSSProperties,
  type ReactNode,
  type RefObject,
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
} from 'react';
import { Link, useLocation } from 'react-router';
import type { CategoryId } from '../../shared/categories.ts';
import { capitalize, count, localDate } from '../../shared/format.ts';
import type { Home, HomeProperty } from '../../shared/home.ts';
import { dollars } from '../../shared/money.ts';
import { mailLines } from '../../shared/need-words.ts';
import { outsideWords } from '../../shared/outside.ts';
import {
  hasMail as asksForMail,
  isAsking,
  mailForNow,
  type Question,
  questionKey,
  questionsOf,
  waitingIn,
} from '../../shared/questions.ts';
import { t } from '../../shared/translate.ts';
import { useWritableClusters } from '../account.tsx';
import { useAction, useRead } from '../data.ts';
import { backTo, expensesPath } from '../links.ts';
import { houseOf, nameOf } from '../properties.ts';
import { tx } from '../rich.tsx';
import { Problem } from '../ui/Field.tsx';
import { Gliding, MAILBOX } from '../ui/Gliding.tsx';
import { LitWindow } from '../ui/Icon.tsx';
import { JustDoneNote } from '../ui/JustDoneNote.tsx';
import type { Finished } from '../ui/NeedAction.tsx';
import { PhoneInvite } from '../ui/PhoneInvite.tsx';
import { Tabs, TopBar, useDocumentTitle } from '../ui/Shell.tsx';
import { useMatches } from '../ui/useMatches.ts';
import { useSize } from '../ui/useSize.ts';
import { Ask, AskAboutMail } from './Ask.tsx';
import { Backdrop, Say } from './Backdrop.tsx';
import { Greeting, NoHousesYet } from './Greeting.tsx';
import { Hillside } from './Hillside.tsx';
import { HandledList, WaitingList } from './Lists.tsx';
import { HouseOnLot, MailboxOnLot } from './Lot.tsx';
import { HILL_LOTS, layOut, roomUpFront, SHORT_SCREEN } from './layout.ts';
import { settle } from './neighborhood.ts';
import { useSky } from './SkyProvider.tsx';
import { useNightfall } from './useEvening.ts';
import { isMailEmpty, keepOrder } from './words.ts';

const NAME = 'your property, unf*ed';
const LONG_NAME = 26;
const MOST_HILL_NEWS = 3;

interface Done extends Finished {
  /** The question it answered, and the houses that was about. */
  question: string;
  homes: string[];
}

export function StreetPage() {
  const today = localDate(new Date());
  const { data: home, error, reload } = useRead('get_home', { today });
  const { standAt } = useSky();
  const [first] = home?.homes ?? [];
  useDocumentTitle(t`Home`);
  useEffect(() => {
    if (first) standAt(first.state, first.zip);
  }, [first, standAt]);

  if (home) return <Street home={home} today={today} />;
  return (
    <Scene>
      <Say>
        {error && (
          <>
            <h1>{t`Can’t see the street.`}</h1>
            <p>{error.message}</p>
            <button type="button" className="button" onClick={reload}>{t`Try again`}</button>
          </>
        )}
      </Say>
    </Scene>
  );
}

interface SceneProps {
  children: ReactNode;
  className?: string;
  style?: CSSProperties;
}

function Scene({ children, className, style }: SceneProps) {
  return (
    <Backdrop className={className} style={style}>
      <TopBar name={NAME} />
      <main>{children}</main>
      <JustDoneNote />
      <PhoneInvite />
      <Tabs />
    </Backdrop>
  );
}

/** On a street wider than the screen, brings one place to the middle. The first time it is there already. */
function useInTheMiddle(
  street: RefObject<HTMLElement | null>,
  place: string | undefined,
  width: number,
): void {
  const hasMoved = useRef(false);
  useLayoutEffect(() => {
    const list = street.current;
    if (!list || width === 0 || place === undefined) return;
    const lot = [...list.querySelectorAll<HTMLElement>('[data-place]')].find(
      (one) => one.dataset.place === place,
    );
    if (!lot) return;
    list.scrollTo({
      left: lot.offsetLeft - (list.clientWidth - lot.clientWidth) / 2,
      behavior: hasMoved.current ? 'smooth' : 'instant',
    });
    hasMoved.current = true;
  }, [street, place, width]);
}

function Street({ home, today }: { home: Home; today: string }) {
  const { homes: all, mailbox, handled, year } = home;
  const canAdd = useWritableClusters().length > 0;
  const { season, isFreezing } = useSky();
  const { state: cameFrom } = useLocation() as { state: { home?: string } | null };
  const [order, setOrder] = useState<string[]>([]);
  const [done, setDone] = useState<Done[]>([]);
  const [current, setCurrent] = useState<string | null>(null);
  const [most, setMost] = useState(0);
  const [hasActed, setActed] = useState(false);
  const [later, setLater] = useState<string[]>([]);
  const [list, setList] = useState<'handled' | 'waiting' | null>(null);
  const isShort = useMatches(SHORT_SCREEN);
  const [ref, size] = useSize<HTMLUListElement>();
  const [words, { bottom: wordsBottom }] = useSize<HTMLElement>();

  const ids = keepOrder(
    order,
    all.map(({ id }) => id),
  );
  const idsText = ids.join();
  useEffect(() => setOrder(idsText ? idsText.split(',') : []), [idsText]);
  const homes = ids.flatMap((id) => all.find((one) => one.id === id) ?? []);
  const { front, behind } = settle(homes, {
    room: roomUpFront(size.width),
    stay: new Set(done.flatMap((one) => one.homes)),
  });

  const hasHomes = homes.length > 0;
  const inLine = (one: Question) => later.indexOf(questionKey(one));
  const questions = questionsOf(homes).toSorted((a, b) => inLine(a) - inLine(b));
  const mail = mailForNow(mailbox);
  const hasMail = hasHomes && asksForMail(mailbox);
  const [next] = questions;
  const isMailNext = hasMail && next !== undefined && inLine(next) >= 0;
  const asked = questions.find((one) => questionKey(one) === current) ?? (isMailNext ? undefined : next);
  const askedKey = asked ? questionKey(asked) : null;
  if (askedKey !== current) setCurrent(askedKey);
  const left = questions.length + Number(hasMail);
  if (left > most) setMost(left);
  const isAsleep = hasHomes ? left === 0 : isMailEmpty(mailbox);
  useNightfall(isAsleep && done.length > 0);

  const waiting = waitingIn(homes);
  const waitingBills = mailbox.bills.filter((bill) => bill.waitsUntil !== null);
  const waitingMail = hasHomes && !isMailEmpty(mail) && !hasMail ? mail : null;
  const canWait = waiting.length + waitingBills.length + Number(waitingMail !== null);
  const lastDone = done.at(-1);
  const canUndo = done.findLast((one) => one.undo !== null);
  const undo = useAction(async (last: Done) => {
    await last.undo?.();
    setDone((before) => before.filter((one) => one !== last));
  });
  const undoLast = async () => {
    if (canUndo && (await undo.run(canUndo))) setCurrent(canUndo.question);
  };
  const finish = (question: string, about: string[]) => (finished: Finished) => {
    setActed(true);
    setDone((before) => [...before, { ...finished, question, homes: about }]);
  };

  const askLater = (question: string) => {
    setActed(true);
    setLater((before) => [...before.filter((one) => one !== question), question]);
    setCurrent(null);
  };

  const hasFoot = most > 0 || canWait > 0;
  const { scale, lot, smallLot, gap, below, neededHeight } = layOut(size, wordsBottom, {
    houses: front.length + (behind.length > 0 ? HILL_LOTS : 0),
    isAsking: hasFoot,
    isShort,
  });
  const style = {
    '--scale': scale,
    '--lot': `${lot}px`,
    '--small-lot': `${smallLot}px`,
    '--gap': `${gap}px`,
    '--info': `${below}px`,
    '--needed': `${neededHeight}px`,
  } as CSSProperties;

  const askedHomes = new Set(asked?.map((one) => one.home.id));
  const askedPlace = asked?.[0].home.id ?? (hasMail ? MAILBOX : front[0]?.id);
  // Until something is answered here, the house that somebody just came back from.
  useInTheMiddle(ref, (hasActed ? undefined : cameFrom?.home) ?? askedPlace, size.width);

  const mood = isAsleep ? 'asleep' : left > 0 ? 'asking' : '';
  return (
    <Scene className={hasHomes ? `home-street ${mood}` : mood} style={style}>
      <Say ref={words} isLive>
        {hasHomes ? (
          <Greeting
            left={left}
            handled={handled}
            today={today}
            lastDone={lastDone}
            canUndo={canUndo}
            isUndoing={undo.isBusy}
            onUndo={undoLast}
            onSeeHandled={() => setList('handled')}
          />
        ) : (
          <NoHousesYet canAdd={canAdd} mailbox={mailbox} />
        )}
        <Problem error={undo.error} />
      </Say>
      <ul className="street" ref={ref}>
        {front.map((one, i) => (
          <li
            key={one.id}
            data-place={one.id}
            className={`lot ${isAsking(one) ? '' : 'off'} ${askedHomes.has(one.id) ? 'is-asked' : ''}`}
            style={{ zIndex: front.length + 1 - i }}
          >
            <Link to={`/properties/${one.id}`} state={fromStreet(one.id)} tabIndex={-1} aria-hidden="true">
              <Gliding id={one.id}>
                <HouseOnLot
                  house={houseOf(one)}
                  season={season}
                  outside={one.outside}
                  hasIcicles={isFreezing}
                />
              </Gliding>
            </Link>
            <div className="info">
              <HouseWords home={one} />
              {isAsleep && <YearSoFar home={one} year={year} />}
            </div>
          </li>
        ))}
        {behind.length > 0 && (
          <li className="lot behind">
            <Hillside homes={behind} />
            <div className="info">
              <HillWords homes={behind} isAsleep={isAsleep} />
            </div>
          </li>
        )}
        <li
          data-place={MAILBOX}
          className={`lot small ${(hasHomes ? hasMail : !isMailEmpty(mailbox)) ? '' : 'off'} ${hasMail && !asked ? 'is-asked' : ''}`}
        >
          <Link to="/mailbox" tabIndex={-1} aria-hidden="true">
            <Gliding id={MAILBOX}>
              <MailboxOnLot />
            </Gliding>
          </Link>
          <div className="info">
            <MailWords mailbox={mailbox} isShort={hasHomes && !isAsleep} canOpen={!hasHomes} />
          </div>
        </li>
      </ul>
      {asked && (
        <Ask
          key={askedKey}
          question={asked}
          today={today}
          takesFocus={hasActed}
          onLater={left > 1 ? () => askLater(questionKey(asked)) : null}
          onFinish={finish(questionKey(asked), [...askedHomes])}
        />
      )}
      {!asked && hasMail && (
        <AskAboutMail
          mailbox={mail}
          today={today}
          takesFocus={hasActed}
          onLater={null}
          onFinish={finish(MAILBOX, [])}
        />
      )}
      {hasHomes && hasFoot && (
        <footer className="ask-foot">
          {most > 0 && <Windows left={left} most={most} />}
          {canWait > 0 && (
            <button type="button" className="ask-later" onClick={() => setList('waiting')}>
              {canWaitWords(canWait, left > 0)}
            </button>
          )}
        </footer>
      )}
      <WaitingList
        waiting={waiting}
        bills={waitingBills}
        mailbox={waitingMail}
        today={today}
        isOpen={list === 'waiting'}
        onClose={() => setList(null)}
      />
      <HandledList
        handled={handled}
        today={today}
        isOpen={list === 'handled'}
        onClose={() => setList(null)}
      />
    </Scene>
  );
}

/** So the way back from a house goes to the street, and to that house. */
const fromStreet = (id: string) => backTo('/', t`Home`, { home: id });

function canWaitWords(total: number, isMore: boolean): string {
  if (total === 1) return isMore ? t`One more can wait` : t`One thing can wait`;
  const many = capitalize(count(total));
  return isMore ? t`${many} more can wait` : t`${many} things can wait`;
}

/** One lit window for each question. They go dark one by one. */
function Windows({ left, most }: { left: number; most: number }) {
  return (
    <p className="ask-windows">
      {Array.from({ length: most }, (_, i) => (
        <span key={i} className={i < most - left ? 'is-out' : ''}>
          <LitWindow />
        </span>
      ))}
      <span className="unseen">{t`${left} left`}</span>
    </p>
  );
}

function HouseWords({ home }: { home: HomeProperty }) {
  const label = nameOf(home);
  const news = home.outside.map(outsideWords).join('. ');
  return (
    <>
      <h2 className={label.length > LONG_NAME ? 'long' : ''}>
        <Link to={`/properties/${home.id}`} state={fromStreet(home.id)}>
          {label}
        </Link>
      </h2>
      {news !== '' && (
        <p className="outside-words" title={news}>
          {news}
        </p>
      )}
    </>
  );
}

function YearSoFar({ home, year }: { home: HomeProperty; year: number }) {
  const { spent } = home;
  const rowsOf = (category?: CategoryId) =>
    expensesPath({ cluster: home.clusterId, property: home.id, year, category });
  const lines = [
    [t`Taxes`, spent.taxes, rowsOf('taxes')],
    [t`Insurance`, spent.insurance, rowsOf('insurance')],
    [t`Repairs`, spent.repairs, rowsOf('repairs')],
    [t`Everything else`, spent.everythingElse, `/properties/${home.id}?year=${year}`],
  ] as const;
  return (
    <>
      <p>{tx`Spent in ${year}`}</p>
      <strong>
        <Link to={rowsOf()}>{dollars(spent.total)}</Link>
      </strong>
      <dl>
        {lines.map(([label, amount, to]) => (
          <div key={label}>
            <dt>{label}</dt>
            <dd>
              <Link to={to}>{dollars(amount).replace('$', '')}</Link>
            </dd>
          </div>
        ))}
      </dl>
    </>
  );
}

function HillWords({ homes, isAsleep }: { homes: HomeProperty[]; isAsleep: boolean }) {
  const news = homes.flatMap((one) => one.outside.map((what) => `${nameOf(one)}: ${outsideWords(what)}`));
  return (
    <>
      <h2>
        <Link to="/properties">{tx`${capitalize(count(homes.length))} more`}</Link>
      </h2>
      {isAsleep ? (
        <>
          <p className="what">{t`Asleep. Nothing needed.`}</p>
          {news.slice(0, MOST_HILL_NEWS).map((line) => (
            <p key={line}>{line}</p>
          ))}
        </>
      ) : (
        news.length > 0 && (
          <p className="outside-words" title={news.join('. ')}>
            {news.join('. ')}
          </p>
        )
      )}
    </>
  );
}

interface MailWordsProps {
  mailbox: Home['mailbox'];
  /** While something is asked, only its name. */
  isShort: boolean;
  canOpen: boolean;
}

function MailWords({ mailbox, isShort, canOpen }: MailWordsProps) {
  const name = (
    <h2>
      <Link to="/mailbox">{t`Mailbox`}</Link>
    </h2>
  );
  if (isMailEmpty(mailbox)) {
    return (
      <>
        {name}
        {!isShort && <p className="what">{t`Empty.`}</p>}
      </>
    );
  }
  return (
    <>
      {name}
      {!isShort && (
        <ul className="what">
          {mailLines(mailbox).map((line) => (
            <li key={line}>{line}</li>
          ))}
        </ul>
      )}
      {canOpen && (
        <div className="actions">
          <Link className="do" to="/mailbox">{t`Open it`}</Link>
        </div>
      )}
    </>
  );
}
