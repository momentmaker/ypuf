import { type CSSProperties, type ReactNode, useEffect, useRef, useState } from 'react';
import { Link } from 'react-router';
import type { CategoryId } from '../../shared/categories.ts';
import { capitalize, localDate, recordWords } from '../../shared/format.ts';
import type { Home, HomeProperty } from '../../shared/home.ts';
import { dollars } from '../../shared/money.ts';
import { mailLines, needPath, needWords } from '../../shared/need-words.ts';
import { outsideWords } from '../../shared/outside.ts';
import { roleAllows } from '../../shared/roles.ts';
import { plural, t } from '../../shared/translate.ts';
import { freezeNight } from '../../shared/weather.ts';
import { isYearEnd } from '../../shared/year.ts';
import { hasRoom, useAccount, useWritableClusters } from '../account.tsx';
import { useAction, useRead } from '../data.ts';
import { expensesPath } from '../links.ts';
import { houseOf, nameOf } from '../properties.ts';
import { tx } from '../rich.tsx';
import { Problem } from '../ui/Field.tsx';
import { type Finished, NeedAction } from '../ui/NeedAction.tsx';
import { Tabs, TopBar, useDocumentTitle } from '../ui/Shell.tsx';
import { useSize } from '../ui/useSize.ts';
import { Backdrop, Say } from './Backdrop.tsx';
import { Hillside } from './Hillside.tsx';
import { EmptyLot, HouseOnLot, MailboxOnLot } from './Lot.tsx';
import { HILL_LOTS, layOut, roomUpFront } from './layout.ts';
import { settle } from './neighborhood.ts';
import { useSky } from './SkyProvider.tsx';
import { isDaylight } from './sky.ts';
import { count, headline, invitationLine, isMailEmpty, keepOrder, needSummary } from './words.ts';

const NAME = 'your property, unf*ed';
const LONG_NAME = 26;

type Done = Finished & { propertyId: string };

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
      <Tabs />
    </Backdrop>
  );
}

const MOST_HILL_NEWS = 3;

function Street({ home, today }: { home: Home; today: string }) {
  const account = useAccount();
  const canAdd = useWritableClusters().length > 0;
  const { season, isFreezing } = useSky();
  const [order, setOrder] = useState<string[]>([]);
  const [done, setDone] = useState<Done[]>([]);
  const [ref, size] = useSize<HTMLUListElement>();
  const [words, { bottom: wordsBottom }] = useSize<HTMLElement>();
  const mailbox = useRef<HTMLLIElement>(null);

  const ids = keepOrder(
    order,
    home.homes.map(({ id }) => id),
  );
  const idsText = ids.join();
  useEffect(() => setOrder(idsText ? idsText.split(',') : []), [idsText]);
  const homes = ids.flatMap((id) => home.homes.find((one) => one.id === id) ?? []);
  const { front, behind } = settle(homes, {
    room: roomUpFront(size.width),
    stay: new Set(done.map(({ propertyId }) => propertyId)),
  });

  const undo = useAction(async (last: Done) => {
    await last.undo();
    setDone((all) => all.filter((one) => one !== last));
  });
  const isMailDone = isMailEmpty(home.mailbox);
  const isAsleep = isMailDone && homes.every(({ needs }) => needs.length === 0);
  const smallLots = 1 + Number(canAdd);
  const { scale, lot, smallLot, gap, below, neededHeight } = layOut(size, wordsBottom, {
    houses: front.length + (behind.length > 0 ? HILL_LOTS : 0),
    smallLots,
  });
  const style = {
    '--scale': scale,
    '--lot': `${lot}px`,
    '--small-lot': `${smallLot}px`,
    '--gap': `${gap}px`,
    '--info': `${below}px`,
    '--needed': `${neededHeight}px`,
  } as CSSProperties;

  return (
    <Scene className={isAsleep ? 'asleep' : ''} style={style}>
      <Say ref={words} isLive>
        {homes.length === 0 ? (
          <NoHousesYet canAdd={canAdd} mailbox={home.mailbox} />
        ) : (
          <Greeting
            home={home}
            isAsleep={isAsleep}
            today={today}
            lastDone={done.at(-1)}
            onUndo={undo.run}
            isUndoing={undo.isBusy}
            onOpenMail={() => mailbox.current?.scrollIntoView({ inline: 'center', block: 'nearest' })}
          />
        )}
        <Problem error={undo.error} />
      </Say>
      <ul className="street" ref={ref}>
        {front.map((one, i) => {
          const lastHere = done.findLast(({ propertyId }) => propertyId === one.id);
          return (
            <li
              key={one.id}
              className={`lot ${one.needs.length === 0 ? 'off' : ''}`}
              style={{ zIndex: front.length + 1 - i }}
            >
              <Link to={`/properties/${one.id}`} tabIndex={-1} aria-hidden="true">
                <HouseOnLot
                  house={houseOf(one)}
                  season={season}
                  outside={one.outside}
                  hasIcicles={isFreezing}
                />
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
                    <UndoButton isBusy={undo.isBusy} onUndo={() => undo.run(lastHere)}>{t`Undo`}</UndoButton>
                  </p>
                )}
              </div>
            </li>
          );
        })}
        {behind.length > 0 && (
          <li className="lot behind">
            <Hillside homes={behind} />
            <div className="info">
              <h2>
                <Link to="/properties">{tx`${capitalize(count(behind.length))} more`}</Link>
              </h2>
              <p className="what">{t`Asleep. Nothing needed.`}</p>
              {behind
                .flatMap((one) => one.outside.map((what) => `${nameOf(one)}: ${outsideWords(what)}`))
                .slice(0, MOST_HILL_NEWS)
                .map((line) => (
                  <p key={line}>{line}</p>
                ))}
            </div>
          </li>
        )}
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
  mailbox: Home['mailbox'];
}

function NoHousesYet({ canAdd, mailbox: { drafts, invitations } }: NoHousesYetProps) {
  const [found] = drafts;
  if (found) {
    return (
      <>
        <h1>{t`Look what turned up.`}</h1>
        <p>
          {tx`${found.agent ?? t`Your AI`} found ${recordWords(found)}. Check them, and your houses go up right here.`}
        </p>
        <Link to={`/drafts/${found.clusterId}`} className="button">{t`Check them`}</Link>
      </>
    );
  }
  if (invitations.length > 0) {
    return (
      <>
        <h1>{t`You’re invited.`}</h1>
        <p>{invitationLine(invitations)}</p>
        <Link to="/mailbox" className="button">{t`Open the mailbox`}</Link>
      </>
    );
  }
  return (
    <>
      <h1>{t`Quiet street.`}</h1>
      {canAdd ? (
        <>
          <p>{t`Add your first rental, and its house goes up right here.`}</p>
          <Link to="/properties/new" className="button">{t`Add a property`}</Link>
          <p>
            {tx`Got it all in a spreadsheet? ${<Link to="/bring-in">{t`Your AI can bring it in`}</Link>}`}
          </p>
        </>
      ) : (
        <p>{t`Nothing is shared with you yet.`}</p>
      )}
    </>
  );
}

interface GreetingProps {
  home: Home;
  isAsleep: boolean;
  today: string;
  lastDone: Done | undefined;
  onUndo: (last: Done) => void;
  isUndoing: boolean;
  onOpenMail: () => void;
}

/** Pipes can't wait, so this comes before the mail. */
function FreezeNews() {
  const { data } = useRead('get_weather');
  const cold = data?.filter(({ freeze }) => freeze !== null) ?? [];
  const freeze = cold.toSorted((a, b) => (a.freeze?.low ?? 0) - (b.freeze?.low ?? 0))[0]?.freeze;
  if (!freeze) return null;
  const waiting = cold.flatMap(({ tenants }) => tenants).filter(({ toldAt }) => toldAt === null).length;
  return (
    <p>
      {tx`A hard freeze is coming ${freezeNight(freeze)}, down to ${freeze.low}°. ${<Link to="/freeze">{waiting > 0 ? t`Tell your tenants` : t`Everyone knows`}</Link>}`}
    </p>
  );
}

function Greeting({ home, isAsleep, today, lastDone, onUndo, isUndoing, onOpenMail }: GreetingProps) {
  const { homes, mailbox } = home;
  const needsNothing = homes.every(({ needs }) => needs.length === 0);
  const { sun } = useSky();
  const resting = isDaylight(sun.height) ? t`napping` : t`asleep`;
  const line = isAsleep
    ? t`Nothing needs you. The whole street’s ${resting}.`
    : needsNothing
      ? t`The houses are ${resting}. Just the mail left.`
      : needSummary(homes);
  return (
    <>
      <h1>{headline(homes, mailbox)}</h1>
      <p>{line}</p>
      {isAsleep && lastDone && (
        <p>
          <UndoButton isBusy={isUndoing} onUndo={() => onUndo(lastDone)}>{t`Undo the last one`}</UndoButton>
        </p>
      )}
      {isAsleep && !lastDone && (
        <p>
          {isYearEnd(today) ? (
            <Link to="/year">{t`See your year`}</Link>
          ) : (
            <Link to="/report">{t`See your week`}</Link>
          )}
        </p>
      )}
      {!lastDone && <FreezeNews />}
      {!isAsleep && !isMailEmpty(mailbox) && (
        <p>
          <button type="button" onClick={onOpenMail}>{t`There’s mail, too`}</button>
        </p>
      )}
    </>
  );
}

function HouseWords(props: { home: HomeProperty; year: number; isAsleep: boolean; children: ReactNode }) {
  const { home, year, isAsleep, children } = props;
  const { spent } = home;
  const rowsOf = (category?: CategoryId) =>
    expensesPath({ cluster: home.clusterId, property: home.id, year, category });
  const label = home.nickname ?? home.street;
  const name = (
    <h2 className={label.length > LONG_NAME ? 'long' : ''}>
      <Link to={`/properties/${home.id}`}>{label}</Link>
    </h2>
  );
  const newsWords = home.outside.map(outsideWords).join('. ');
  const news = newsWords !== '' && (
    <p className="outside-words" title={newsWords}>
      {newsWords}
    </p>
  );
  if (isAsleep) {
    const lines = [
      [t`Taxes`, spent.taxes, rowsOf('taxes')],
      [t`Insurance`, spent.insurance, rowsOf('insurance')],
      [t`Repairs`, spent.repairs, rowsOf('repairs')],
      [t`Everything else`, spent.everythingElse, `/properties/${home.id}?year=${year}`],
    ] as const;
    return (
      <>
        {name}
        {news}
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
  return (
    <>
      {name}
      {news}
      {children}
      {home.needs.length === 0 && (
        <>
          <p className="what">{t`Asleep. Nothing needed.`}</p>
          <p className="year">{tx`${<Link to={rowsOf()}>{dollars(spent.total)}</Link>} spent in ${year}`}</p>
        </>
      )}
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
        {need.kind === 'rent' ? <Link to={needPath(need, home.id)}>{what}</Link> : what}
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
          <Link
            className="text-button"
            to={`/properties/${home.id}`}
          >{tx`and ${count(others.length)} more`}</Link>
        </p>
      )}
    </>
  );
}

function MailWords({ mailbox }: { mailbox: Home['mailbox'] }) {
  if (isMailEmpty(mailbox)) {
    return (
      <>
        <h2>{t`Mailbox`}</h2>
        <p className="what">{t`Empty.`}</p>
      </>
    );
  }
  return (
    <>
      <h2>
        <Link to="/mailbox">{t`Mailbox`}</Link>
      </h2>
      <ul className="what">
        {mailLines(mailbox).map((line) => (
          <li key={line}>{line}</li>
        ))}
      </ul>
      <div className="actions">
        <Link className="do" to="/mailbox">{t`Open it`}</Link>
      </div>
    </>
  );
}

function EmptyLotWords({ contactEmail, left }: { contactEmail: string | null; left: number | null }) {
  if (left !== null && left <= 0) {
    return (
      <>
        <h2>{t`Street’s full`}</h2>
        <p className="what">{t`Got more rentals?`}</p>
        {contactEmail && (
          <p>
            <a
              className="text-button"
              href={`mailto:${contactEmail}?subject=More%20properties`}
            >{t`Ask for room`}</a>
          </p>
        )}
      </>
    );
  }
  return (
    <>
      <h2>{t`Empty lot`}</h2>
      <p className="what">{left === null ? t`Room to grow.` : t`Room for ${plural(left, 'house')}.`}</p>
      <p>
        <Link className="text-button" to="/properties/new">{t`Add a property`}</Link>
      </p>
    </>
  );
}
