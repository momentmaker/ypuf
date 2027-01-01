import { useState } from 'react';
import { useLocation } from 'react-router';
import { t } from '../../shared/translate.ts';
import { useWritableClusters } from '../account.tsx';
import { type Invitation, invitationFor } from '../invitation.ts';
import { useJustDone } from '../just-done.ts';
import { showExample, useNotifications } from '../notifications.ts';
import { addIcon, sayNo, useDevice } from '../phone.ts';
import { useSite } from '../site.tsx';
import { AddByHand } from './AddByHand.tsx';
import { Problem } from './Field.tsx';
import { Sheet } from './Sheet.tsx';
import './phone-invite.css';

/** Two have the same switch, and on the third somebody decides about something that matters more. */
const PAGES_WITHOUT = ['/settings', '/by-itself', '/connect'];

/**
 * Offers the icon or notifications once, at a moment when they make sense. Settings has both for later. It belongs to
 * no page, because what somebody started here goes on while they open another one.
 */
export function PhoneInvite() {
  const offered = invitationFor(useDevice());
  // Once the phone said yes there is nothing to offer, but the rest can still go wrong.
  const [isTurningOn, setTurningOn] = useState(false);
  const invitation = isTurningOn ? 'notifications' : offered;
  const canWrite = useWritableClusters().length > 0;
  const isBusyWithSomething = useJustDone() !== null;
  const isOutOfPlace = PAGES_WITHOUT.includes(useLocation().pathname);
  if (isTurningOn && isOutOfPlace) setTurningOn(false);
  const [isShowingHow, setShowingHow] = useState(false);
  const closeGuide = () => {
    setShowingHow(false);
    sayNo('icon');
  };
  return (
    <>
      {invitation && canWrite && !isBusyWithSomething && !isOutOfPlace && (
        <aside className="phone-invite" aria-label={t`For your phone`}>
          {invitation === 'icon' ? (
            <IconOffer onShowHow={() => setShowingHow(true)} />
          ) : (
            <NotifyOffer onTry={setTurningOn} />
          )}
        </aside>
      )}
      <Sheet title={t`Put ypuf on your home screen`} isOpen={isShowingHow} onClose={closeGuide}>
        <AddByHand />
      </Sheet>
    </>
  );
}

function IconOffer({ onShowHow }: { onShowHow: () => void }) {
  const { howToAdd } = useDevice();
  return (
    <>
      <AppIcon />
      <div>
        <h2>{t`Put ypuf on your home screen?`}</h2>
        <p>{t`It opens from its own icon, like an app.`}</p>
        <p className="phone-invite-do">
          {howToAdd === 'one tap' ? (
            <button type="button" className="button" onClick={() => void addIcon()}>{t`Add it`}</button>
          ) : (
            <button type="button" className="button" onClick={onShowHow}>{t`Show me how`}</button>
          )}
          <NotNow invitation="icon" />
        </p>
      </div>
    </>
  );
}

function NotifyOffer({ onTry }: { onTry: (isTurningOn: boolean) => void }) {
  const isDemo = useSite()?.isDemo ?? false;
  const { turn, isOn } = useNotifications();
  const turnOn = async () => {
    onTry(true);
    if (await turn.run(true)) onTry(false);
  };
  return (
    <>
      <AppIcon count={1} />
      <div>
        <h2>{t`Want to hear right away?`}</h2>
        <p>{t`When something can’t wait, rent comes in, or somebody signs.`}</p>
        <Problem error={turn.error} />
        <p className="phone-invite-do">
          <button
            type="button"
            className="button"
            disabled={turn.isBusy || (!isDemo && isOn === undefined)}
            onClick={() => void (isDemo ? showExample() : turnOn())}
          >
            {isDemo ? t`Show me one` : turn.isBusy ? t`One moment…` : t`Turn on`}
          </button>
          <NotNow invitation="notifications" onSaid={() => onTry(false)} />
        </p>
      </div>
    </>
  );
}

function NotNow({ invitation, onSaid }: { invitation: Invitation; onSaid?: () => void }) {
  const say = () => {
    sayNo(invitation);
    onSaid?.();
  };
  return <button type="button" className="text-button" onClick={say}>{t`Not now`}</button>;
}

function AppIcon({ count }: { count?: number }) {
  return (
    <span className="app-icon" aria-hidden="true">
      <img src="/icon-192.png" alt="" width={56} height={56} />
      {count !== undefined && <b>{count}</b>}
    </span>
  );
}
