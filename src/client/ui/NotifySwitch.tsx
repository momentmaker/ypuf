import { t } from '../../shared/translate.ts';
import { type Notifications, showExample, useNotifications } from '../notifications.ts';
import { useDevice } from '../phone.ts';
import { useSite } from '../site.tsx';
import { SwitchRow } from './Switch.tsx';
import './switch.css';

const REASONS: Record<NonNullable<Notifications['problem']>, string> = {
  'needs icon': t`An iPhone allows this only from the icon on your home screen`,
  blocked: t`This browser blocks them. Allow notifications for ypuf in its settings`,
  impossible: t`This browser can’t show notifications`,
};

/** Each phone and computer has its own. */
export function NotifySwitch() {
  const isDemo = useSite()?.isDemo ?? false;
  const { isPhone } = useDevice();
  const { problem, isOn, turn } = useNotifications();
  const name = isPhone ? t`Tells you on this phone` : t`Tells you on this computer`;
  const about =
    problem === null ? t`When something can’t wait, rent comes in, or somebody signs` : REASONS[problem];
  if (isDemo) {
    return (
      <li className="switch-row">
        <div className="row">
          <span className="grow">
            <span className="name">{name}</span>
            <span className="soft">{about}</span>
          </span>
          {problem === null && (
            <button type="button" className="text-button" onClick={() => void showExample()}>
              {t`Show me one`}
            </button>
          )}
        </div>
      </li>
    );
  }
  return (
    <SwitchRow
      name={name}
      about={about}
      isOn={problem === null && isOn === true}
      isBusy={turn.isBusy || (problem === null && isOn === undefined)}
      isLocked={problem !== null}
      onTurn={turn.run}
      error={turn.error}
    />
  );
}
