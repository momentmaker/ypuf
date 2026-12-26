import { useParams } from 'react-router';
import type { ListingDetail } from '../../shared/records.ts';
import { t } from '../../shared/translate.ts';
import { useRead } from '../data.ts';
import { CopyText } from '../ui/CopyText.tsx';
import { QrCode } from '../ui/QrCode.tsx';
import { Page } from '../ui/Shell.tsx';
import { Failed } from './Failed.tsx';
import './yard-sign.css';

export function YardSignPage() {
  const { listingId = '' } = useParams();
  const { data: listing, error, reload } = useRead('get_listing', { listingId });
  if (error) return <Failed error={error} onRetry={reload} />;
  return (
    <Page
      title={t`The sign in the yard`}
      back={{ to: `/listings/${listingId}#sign`, label: t`Listing` }}
      {...(listing && { subtitle: listing.place.street })}
    >
      {listing?.signUrl && <Sign listing={listing} url={listing.signUrl} />}
      {listing?.signUrl === null && (
        <p>{t`This home has no sign yet. It gets one when you take applications.`}</p>
      )}
    </Page>
  );
}

/** One sheet of paper, for a sleeve in the yard or the inside of a window. In English, like every sign on the street. */
function Sign({ listing, url }: { listing: ListingDetail; url: string }) {
  const { contact } = listing;
  const typed = url.replace(/^https?:\/\//, '');
  return (
    <div className="yard-sign-page">
      <div className="no-print">
        <p>{t`One sheet of paper. Put it in a clear sleeve on your yard sign, or inside a front window. The code never changes, so it works for the next tenants, too. While no ad is up, it only says that the home isn’t for rent.`}</p>
        <div className="form-actions after">
          <button type="button" className="button" onClick={() => window.print()}>
            {t`Print`}
          </button>
          <CopyText text={url} label={t`Copy the link`} />
        </div>
      </div>
      <div className="yard-sign-sheet" lang="en">
        <p className="yard-sign-title">For rent</p>
        <QrCode text={url} label={`Code for ${listing.place.street}`} />
        <p className="yard-sign-scan">Scan to see it and apply</p>
        <p className="yard-sign-address">{typed}</p>
        {contact && <p className="yard-sign-contact">{contact}</p>}
      </div>
    </div>
  );
}
