import { Link } from 'react-router';
import { t } from '../../shared/translate.ts';
import { Icon } from '../ui/Icon.tsx';
import { OTHER_PLACES } from '../ui/places.ts';
import { Page } from '../ui/Shell.tsx';

export function MorePage() {
  return (
    <Page title={t`More`}>
      <ul className="rows everything">
        {OTHER_PLACES.map(({ to, label, icon, about }) => (
          <li key={to} className="row">
            <Icon name={icon} />
            <span className="grow">
              <Link to={to} className="name">
                {label}
              </Link>
              <span className="soft">{about}</span>
            </span>
          </li>
        ))}
      </ul>
    </Page>
  );
}
