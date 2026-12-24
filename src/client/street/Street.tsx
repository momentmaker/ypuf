import { type CSSProperties, type ReactNode, useEffect, useRef, useState } from 'react';
import { Link } from 'react-router';
import type { Home, HomeProperty } from '../../shared/home.ts';
import { dollars } from '../../shared/money.ts';
import { roleAllows } from '../../shared/roles.ts';
import { hasRoom, useAccount, useWritableClusters } from '../account.tsx';
import { useAction, useRead } from '../data.ts';
import { localDate, plural } from '../format.ts';
import { Problem } from '../ui/Field.tsx';
import { type Finished, NeedAction } from '../ui/NeedAction.tsx';
import { Tabs, TopBar, useDocumentTitle } from '../ui/Shell.tsx';
import { type Size, useSize } from '../ui/useSize.ts';
import { Backdrop, Words } from './Backdrop.tsx';
import { EmptyLot, HouseOnLot, MailboxOnLot } from './Lot.tsx';
import { guessHouse } from './paint.ts';
import { useSky } from './SkyProvider.tsx';
import { isDaylight } from './sky.ts';
import {
  count,
  headline,
  invitationLine,
  isMailEmpty,
  keepOrder,
  mailLines,
  needSummary,
  needWords,
} from './words.ts';

const NAME = 'your property, unf*ed';
const LONG_NAME = 26;
const LOT_WIDTH = 270;
const LOT_HEIGHT = 264;
const SMALL_LOT_WIDTH = 130;
const SMALL_LOT_PADDING = 24;
const PHONE_WIDTH = 760;
/** These match street.css: where the words start, with a little room under them, and the text below a house. */
const PHONE_WORDS_TOP = 84;
const PHONE_INFO_HEIGHT = 244;

type Done = Finished & { propertyId: string };

export function StreetPage() {
  const today = localDate(new Date());
  const { data: home, error, reload } = useRead('get_home', { today });
  const { standAt } = useSky();
  const [first] = home?.homes ?? [];
  useDocumentTitle('Home');
  useEffect(() => {
    if (first) standAt(first.state, first.zip);
  }, [first, standAt]);

  if (home) return <Street home={home} today={today} />;
  return (
    <Scene>
      <section className="say">
        {error && (
          <>
            <Words as="h1">Can’t see the street.</Words>
            <Words>{error.message}</Words>
            <button type="button" className="button" onClick={reload}>
              Try again
            </button>
          </>
        )}
      </section>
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
      <Tabs />
    </Backdrop>
  );
}

function layOut(
  { width, height }: Size,
  wordsHeight: number,
  houses: number,
  smallLots: number,
): { scale: number; gap: number } {
  if (width === 0) return { scale: 1, gap: 0 };
  if (width <= PHONE_WIDTH) {
    const roomForHouse = height - PHONE_WORDS_TOP - wordsHeight - PHONE_INFO_HEIGHT;
    const fits = Math.min((width * 0.78) / LOT_WIDTH, roomForHouse / LOT_HEIGHT);
    return { scale: Math.max(0.55, fits), gap: 0 };
  }
  const largest = houses <= 1 ? 1.5 : houses <= 3 ? 1.2 : 1.12;
  const gap = houses <= 3 ? 36 : 0;
  const room = width - 90 - smallLots * SMALL_LOT_PADDING - gap * (houses + smallLots - 1);
  const fits = room / (houses * LOT_WIDTH + smallLots * SMALL_LOT_WIDTH);
  const isTooSmallToRead = fits < 0.86;
  return { scale: isTooSmallToRead ? 0.96 : Math.min(fits, largest), gap };
}

function Street({ home, today }: { home: Home; today: string }) {
  const account = useAccount();
  const canAdd = useWritableClusters().length > 0;
  const { season } = useSky();
  const [order, setOrder] = useState<string[]>([]);
  const [done, setDone] = useState<Done[]>([]);
  const [ref, size] = useSize<HTMLUListElement>();
  const [words, { height: wordsHeight }] = useSize<HTMLElement>();
  const mailbox = useRef<HTMLLIElement>(null);

  const ids = keepOrder(
    order,
    home.homes.map(({ id }) => id),
  );
  const idsText = ids.join();
  useEffect(() => setOrder(idsText ? idsText.split(',') : []), [idsText]);
  const homes = ids.flatMap((id) => home.homes.find((one) => one.id === id) ?? []);

  const undo = useAction(async (last: Done) => {
    await last.undo();
    setDone((all) => all.filter((one) => one !== last));
  });
  const isMailDone = isMailEmpty(home.mailbox);
  const isAsleep = isMailDone && homes.every(({ needs }) => needs.length === 0);
  const smallLots = 1 + Number(canAdd);
  const { scale, gap } = layOut(size, wordsHeight, homes.length, smallLots);
  const style = { '--scale': scale, '--gap': `${gap}px` } as CSSProperties;

  return (
    <Scene className={isAsleep ? 'asleep' : ''} style={style}>
      <section className="say" aria-live="polite" ref={words}>
        {homes.length === 0 ? (
          <NoHousesYet canAdd={canAdd} invitations={home.mailbox.invitations} />
        ) : (
          <Greeting
            home={home}
            isAsleep={isAsleep}
            lastDone={done.at(-1)}
            onUndo={undo.run}
            isUndoing={undo.isBusy}
            onOpenMail={() => mailbox.current?.scrollIntoView({ inline: 'center', block: 'nearest' })}
          />
        )}
        <Problem error={undo.error} />
      </section>
      <ul className="street" ref={ref}>
        {homes.map((one, i) => {
          const lastHere = done.findLast(({ propertyId }) => propertyId === one.id);
          return (
            <li
              key={one.id}
              className={`lot ${one.needs.length === 0 ? 'off' : ''}`}
              style={{ zIndex: homes.length - i }}
            >
              <Link to={`/properties/${one.id}`} tabIndex={-1} aria-hidden="true">
                <HouseOnLot house={one.house ?? guessHouse(one.kind, one.id)} season={season} />
              </Link>
              <div className="info">
                <HouseWords home={one} year={home.year} isAsleep={isAsleep}>
                  <NextNeed
                    home={one}
                    today={today}
                    onFinish={(finished) => setDone((all) => [...all, { ...finished, propertyId: one.id }])}
                  />
                </HouseWords>
                {lastHere && !isAsleep && (
                  <p className="just-done">
                    {lastHere.words}.{' '}
                    <UndoButton isBusy={undo.isBusy} onUndo={() => undo.run(lastHere)}>
                      Undo
                    </UndoButton>
                  </p>
                )}
              </div>
            </li>
          );
        })}
        <li className={`lot small ${isMailDone ? 'off' : ''}`} ref={mailbox}>
          <MailboxOnLot />
          <div className="info">
            <MailWords mailbox={home.mailbox} />
          </div>
        </li>
        {canAdd && homes.length > 0 && (
          <li className="lot small">
            <EmptyLot />
            <div className="info">
              <EmptyLotWords
                contactEmail={hasRoom(account) ? null : account.contactEmail}
                left={account.propertyLimit === null ? null : account.propertyLimit - account.propertiesUsed}
              />
            </div>
          </li>
        )}
      </ul>
    </Scene>
  );
}

interface UndoButtonProps {
  isBusy: boolean;
  onUndo: () => void;
  children: string;
}

/** Takes the focus, because the button the owner just pressed is gone. */
function UndoButton({ isBusy, onUndo, children }: UndoButtonProps) {
  const button = useRef<HTMLButtonElement>(null);
  useEffect(() => {
    button.current?.focus({ preventScroll: true });
  }, []);
  return (
    <button type="button" className="text-button" ref={button} disabled={isBusy} onClick={onUndo}>
      {children}
    </button>
  );
}

interface NoHousesYetProps {
  canAdd: boolean;
  invitations: Home['mailbox']['invitations'];
}

function NoHousesYet({ canAdd, invitations }: NoHousesYetProps) {
  if (invitations.length > 0) {
    return (
      <>
        <Words as="h1">You’re invited.</Words>
        <Words>{invitationLine(invitations)}</Words>
        <Link to="/mailbox" className="button">
          Open the mailbox
        </Link>
      </>
    );
  }
  return (
    <>
      <Words as="h1">Quiet street.</Words>
      {canAdd ? (
        <>
          <Words>Add your first rental, and its house goes up right here.</Words>
          <Link to="/properties/new" className="button">
            Add a property
          </Link>
        </>
      ) : (
        <Words>Nothing is shared with you yet.</Words>
      )}
    </>
  );
}

interface GreetingProps {
  home: Home;
  isAsleep: boolean;
  lastDone: Done | undefined;
  onUndo: (last: Done) => void;
  isUndoing: boolean;
  onOpenMail: () => void;
}

function Greeting({ home, isAsleep, lastDone, onUndo, isUndoing, onOpenMail }: GreetingProps) {
  const { homes, mailbox } = home;
  const needsNothing = homes.every(({ needs }) => needs.length === 0);
  const { sun } = useSky();
  const resting = isDaylight(sun.height) ? 'napping' : 'asleep';
  const line = isAsleep
    ? `Nothing needs you. The whole street’s ${resting}.`
    : needsNothing
      ? `The houses are ${resting}. Just the mail left.`
      : needSummary(homes);
  return (
    <>
      <Words as="h1">{headline(homes, mailbox)}</Words>
      <Words>{line}</Words>
      {isAsleep && lastDone && (
        <Words>
          <UndoButton isBusy={isUndoing} onUndo={() => onUndo(lastDone)}>
            Undo the last one
          </UndoButton>
        </Words>
      )}
      {!isAsleep && !isMailEmpty(mailbox) && (
        <Words>
          <button type="button" onClick={onOpenMail}>
            There’s mail, too
          </button>
        </Words>
      )}
    </>
  );
}

function HouseWords(props: { home: HomeProperty; year: number; isAsleep: boolean; children: ReactNode }) {
  const { home, year, isAsleep, children } = props;
  const { spent } = home;
  const label = home.nickname ?? home.street;
  const name = (
    <h2 className={label.length > LONG_NAME ? 'long' : ''}>
      <Link to={`/properties/${home.id}`}>{label}</Link>
    </h2>
  );
  if (isAsleep) {
    const lines = [
      ['Taxes', spent.taxes],
      ['Insurance', spent.insurance],
      ['Repairs', spent.repairs],
      ['Everything else', spent.everythingElse],
    ] as const;
    return (
      <>
        {name}
        <p>Spent in {year}</p>
        <strong>{dollars(spent.total)}</strong>
        <dl>
          {lines.map(([label, amount]) => (
            <div key={label}>
              <dt>{label}</dt>
              <dd>{dollars(amount).replace('$', '')}</dd>
            </div>
          ))}
        </dl>
      </>
    );
  }
  return (
    <>
      {name}
      {home.needs.length === 0 && <p className="what">Asleep. Nothing needed.</p>}
      {children}
      <p className="year">
        {dollars(spent.total)} spent in {year}
      </p>
    </>
  );
}

interface NextNeedProps {
  home: HomeProperty;
  today: string;
  onFinish: (finished: Finished) => void;
}

function NextNeed({ home, today, onFinish }: NextNeedProps) {
  const [need, ...others] = home.needs;
  if (!need) return null;
  const { what, amount, when } = needWords(need, today);
  return (
    <>
      <p className="what" title={what}>
        {what}
      </p>
      {amount && <strong>{amount}</strong>}
      <p>{when}</p>
      <div className="actions">
        {roleAllows(home.role, 'manager') && (
          <NeedAction
            key={need.id}
            need={need}
            clusterId={home.clusterId}
            propertyId={home.id}
            today={today}
            onFinish={onFinish}
          />
        )}
      </div>
      {others.length > 0 && (
        <p>
          <Link className="text-button" to={`/properties/${home.id}`}>
            and {count(others.length)} more
          </Link>
        </p>
      )}
    </>
  );
}

function MailWords({ mailbox }: { mailbox: Home['mailbox'] }) {
  if (isMailEmpty(mailbox)) {
    return (
      <>
        <h2>Mailbox</h2>
        <p className="what">Empty.</p>
      </>
    );
  }
  return (
    <>
      <h2>
        <Link to="/mailbox">Mailbox</Link>
      </h2>
      <ul className="what">
        {mailLines(mailbox).map((line) => (
          <li key={line}>{line}</li>
        ))}
      </ul>
      <div className="actions">
        <Link className="do" to="/mailbox">
          Open it
        </Link>
      </div>
    </>
  );
}

function EmptyLotWords({ contactEmail, left }: { contactEmail: string | null; left: number | null }) {
  if (left !== null && left <= 0) {
    return (
      <>
        <h2>Street’s full</h2>
        <p className="what">Got more rentals?</p>
        {contactEmail && (
          <p>
            <a className="text-button" href={`mailto:${contactEmail}?subject=More%20properties`}>
              Ask for room
            </a>
          </p>
        )}
      </>
    );
  }
  return (
    <>
      <h2>Empty lot</h2>
      <p className="what">{left === null ? 'Room to grow.' : `Room for ${plural(left, 'house')}.`}</p>
      <div className="actions">
        <Link className="do" to="/properties/new">
          Add one
        </Link>
      </div>
    </>
  );
}
