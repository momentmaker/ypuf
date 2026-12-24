import { Link } from 'react-router';
import { t } from '../../shared/translate.ts';
import type { ApiError } from '../api.ts';
import { Page } from '../ui/Shell.tsx';

/** Shown in place of a page that could not load. */
export function Failed({ error, onRetry }: { error: ApiError; onRetry: () => void }) {
  if (error.code === 'not_found' || error.code === 'invalid_input') return <NotFoundPage />;
  return (
    <Page title={t`That didn’t load`}>
      <p>{error.message}</p>
      <p className="after">
        <button type="button" className="button quiet" onClick={onRetry}>{t`Try again`}</button>
      </p>
    </Page>
  );
}

export function NotFoundPage() {
  return (
    <Page title={t`Nobody lives here`}>
      <p>{t`There’s nothing at this address. It may have been deleted, or it isn’t shared with you.`}</p>
      <p className="after">
        <Link to="/" className="button quiet">{t`Go home`}</Link>
      </p>
    </Page>
  );
}
