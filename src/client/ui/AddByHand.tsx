import { t } from '../../shared/translate.ts';
import { useSite } from '../site.tsx';
import { Icon } from './Icon.tsx';
import './add-by-hand.css';

/** Apple lets nobody but the person do it, so these are pictures of where to tap. */
export function AddByHand() {
  const isDemo = useSite()?.isDemo ?? false;
  return (
    <>
      <ol className="add-by-hand">
        <li>
          <div className="by-hand-picture" aria-hidden="true">
            <span className="by-hand-bar">
              <span className="by-hand-address">{location.host}</span>
              <span className="by-hand-dots is-tapped">
                <Icon name="more" size={20} />
              </span>
            </span>
          </div>
          <p>
            {t`Tap the three dots, then Share.`}{' '}
            <span className="soft">
              {t`No dots? Share is in the bar itself.`} <Icon name="share" size={18} />
            </span>
          </p>
        </li>
        <li>
          <div className="by-hand-picture" aria-hidden="true">
            <span className="by-hand-list">
              <span className="by-hand-row">
                <i />
              </span>
              <span className="by-hand-row is-tapped">
                <Icon name="addTile" size={20} />
                {t`Add to Home Screen`}
              </span>
              <span className="by-hand-row">
                <i />
              </span>
            </span>
          </div>
          <p>{t`Scroll down to Add to Home Screen.`}</p>
        </li>
        <li>
          <div className="by-hand-picture" aria-hidden="true">
            <span className="by-hand-last">
              <span>
                <img src="/icon-192.png" alt="" width={30} height={30} />
                <span className="grow">ypuf</span>
                <b className="is-tapped">{t`Add`}</b>
              </span>
              <span>
                <span className="grow">{t`Open as Web App`}</span>
                <i className="by-hand-switch" />
              </span>
            </span>
          </div>
          <p>{t`Leave “Open as Web App” on, and tap Add.`}</p>
        </li>
      </ol>
      {!isDemo && (
        <p className="soft after">{t`It asks you to sign in once more. Type the code from the email there, because the link opens in your browser.`}</p>
      )}
    </>
  );
}
