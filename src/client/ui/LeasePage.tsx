import { useEffect, useState } from 'react';
import { t } from '../../shared/translate.ts';
import { DialogButton } from './DialogButton.tsx';
import './lease-page.css';

/** Opens a page of the lease over the form, so that an answer can be checked without losing sight of it. */
export function LeasePage({ page, picture }: { page: number; picture: Blob }) {
  return (
    <DialogButton
      label={t`Page ${page}`}
      title={t`Page ${page} of your lease`}
      dialogClass="lease-page-dialog"
    >
      {(close) => (
        <>
          <Picture picture={picture} label={t`Page ${page}`} />
          <div className="choices">
            <button type="button" className="button quiet" onClick={close}>{t`Close`}</button>
          </div>
        </>
      )}
    </DialogButton>
  );
}

function Picture({ picture, label }: { picture: Blob; label: string }) {
  const [address, setAddress] = useState<string>();
  useEffect(() => {
    const made = URL.createObjectURL(picture);
    setAddress(made);
    return () => URL.revokeObjectURL(made);
  }, [picture]);
  return address && <img className="lease-page" src={address} alt={label} />;
}
