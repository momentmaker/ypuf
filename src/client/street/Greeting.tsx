import { type ReactNode, useEffect, useRef } from 'react';
import { Link } from 'react-router';
import { capitalize, count, recordWords } from '../../shared/format.ts';
import type { Home } from '../../shared/home.ts';
import { headline } from '../../shared/question-words.ts';
import { t } from '../../shared/translate.ts';
import { freezeNight } from '../../shared/weather.ts';
import { isYearEnd } from '../../shared/year.ts';
import { useRead } from '../data.ts';
import { backTo } from '../links.ts';
import { tx } from '../rich.tsx';
import type { Finished } from '../ui/NeedAction.tsx';
import { useSky } from './SkyProvider.tsx';
import { isDaylight } from './sky.ts';
import { invitationLine } from './words.ts';

interface GreetingProps {
  /** How many questions are left. */
  left: number;
  handled: Home['handled'];
  today: string;
  lastDone: Finished | undefined;
  /** The last thing that can be taken back. A text can't, so it can be an earlier one. */
  canUndo: Finished | undefined;
  isUndoing: boolean;
  onUndo: () => void;
  onSeeHandled: () => void;
}

export function Greeting({
  left,
  handled,
  today,
  lastDone,
  canUndo,
  isUndoing,
  onUndo,
  onSeeHandled,
}: GreetingProps) {
  const { sun } = useSky();
  const isAsleep = left === 0;
  const resting = isDaylight(sun.height) && !lastDone ? t`napping` : t`asleep`;
  return (
    <>
      <h1>{headline(left)}</h1>
      {isAsleep && <p>{t`Nothing needs you. The whole street’s ${resting}.`}</p>}
      {lastDone ? (
        <p>
          {lastDone.words}.{' '}
          {canUndo && (
            <UndoButton key={canUndo.words} isBusy={isUndoing} takesFocus={isAsleep} onUndo={onUndo}>
              {canUndo === lastDone ? t`Undo` : t`Undo “${canUndo.words}”`}
            </UndoButton>
          )}
        </p>
      ) : (
        <>
          <FreezeNews />
          {handled.length > 0 && <HandledLine total={handled.length} onSee={onSeeHandled} />}
          {isAsleep && (isYearEnd(today) || handled.length === 0) && (
            <p>
              {isYearEnd(today) ? (
                <Link to="/year">{t`See your year`}</Link>
              ) : (
                <Link to="/report">{t`See your week`}</Link>
              )}
            </p>
          )}
          {isAsleep && (
            <p>
              <Link to="/ahead">{t`See what’s ahead`}</Link>
            </p>
          )}
        </>
      )}
    </>
  );
}

function HandledLine({ total, onSee }: { total: number; onSee: () => void }) {
  const see = <button type="button" onClick={onSee}>{t`See what`}</button>;
  return (
    <p>
      {total === 1
        ? tx`One thing got done by itself since yesterday. ${see}`
        : tx`${capitalize(count(total))} things got done by themselves since yesterday. ${see}`}
    </p>
  );
}

interface UndoButtonProps {
  isBusy: boolean;
  takesFocus: boolean;
  onUndo: () => void;
  children: string;
}

/** On an empty screen it takes the focus, because the button the owner just pressed is gone. */
function UndoButton({ isBusy, takesFocus, onUndo, children }: UndoButtonProps) {
  const button = useRef<HTMLButtonElement>(null);
  useEffect(() => {
    if (takesFocus) button.current?.focus({ preventScroll: true });
  }, [takesFocus]);
  return (
    <button type="button" ref={button} disabled={isBusy} onClick={onUndo}>
      {children}
    </button>
  );
}

/** Pipes can't wait, so this comes before everything else. */
function FreezeNews(): ReactNode {
  const { data } = useRead('get_weather');
  const cold = data?.filter(({ freeze }) => freeze !== null) ?? [];
  const freeze = cold.toSorted((a, b) => (a.freeze?.low ?? 0) - (b.freeze?.low ?? 0))[0]?.freeze;
  if (!freeze) return null;
  const waiting = cold.flatMap(({ tenants }) => tenants).filter(({ toldAt }) => toldAt === null).length;
  return (
    <p>
      {tx`A hard freeze is coming ${freezeNight(freeze)}, down to ${freeze.low}°. ${(
        <Link to="/freeze" state={backTo('/', t`Home`)}>
          {waiting > 0 ? t`Tell your tenants` : t`Everyone knows`}
        </Link>
      )}`}
    </p>
  );
}

interface NoHousesYetProps {
  canAdd: boolean;
  mailbox: Home['mailbox'];
}

export function NoHousesYet({ canAdd, mailbox: { drafts, invitations } }: NoHousesYetProps) {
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
