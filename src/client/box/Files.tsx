import { type FormEvent, useMemo, useState } from 'react';
import { Link, useNavigate } from 'react-router';
import type { Cluster } from '../../shared/records.ts';
import { plural, t } from '../../shared/translate.ts';
import { useAccount } from '../account.tsx';
import { type ApiError, op } from '../api.ts';
import { carry } from '../carried.ts';
import { useAction, useRead } from '../data.ts';
import { isStatement } from '../dropped-files.ts';
import { noteDone } from '../just-done.ts';
import { bankPath } from '../links.ts';
import { keepingEach, takeBackEach } from '../many.ts';
import { keepAndSend } from '../take-receipts.ts';
import { Problem } from '../ui/Field.tsx';
import { FilePicker } from '../ui/FilePicker.tsx';
import { Icon } from '../ui/Icon.tsx';
import { kindOf, upload } from '../uploads.ts';
import './box.css';
import type { Books } from './heard.ts';

type Kind = 'receipt' | 'statement';

export interface Brought {
  files: File[];
  /** Null when nobody said what they are. */
  as: Kind | null;
}

/** A bank's file says so by its name. A photo or a PDF could be anything. */
export const broughtBy = (files: File[]): Brought => ({
  files,
  as: files.every(isStatement) ? 'statement' : null,
});

export interface Bringer {
  bring: (kind: Kind, files: File[], clusterId: string) => Promise<void>;
  isBusy: boolean;
  error: ApiError | null;
}

/** Takes files to where their kind belongs. */
export function useBringer(onClose: () => void): Bringer {
  const navigate = useNavigate();
  const { id: userId } = useAccount().user;
  const keep = useAction((files: File[], clusterId: string) => keepAndSend({ userId, clusterId }, files));
  const bring = async (kind: Kind, files: File[], clusterId: string) => {
    if (kind === 'statement') carry('statement', files, clusterId);
    else if (!(await keep.run(files, clusterId))) return;
    onClose();
    navigate(kind === 'statement' ? bankPath(clusterId) : '/mailbox');
  };
  return { bring, isBusy: keep.isBusy, error: keep.error };
}

interface FileTilesProps {
  isBusy: boolean;
  onBring: (brought: Brought) => void;
  onClose: () => void;
}

/** The three things that come as a file. */
export function FileTiles({ isBusy, onBring, onClose }: FileTilesProps) {
  return (
    <ul className="box-tiles">
      <li>
        <FilePicker
          className="box-tile"
          isMultiple
          isBusy={isBusy}
          onPick={(files) => onBring({ files, as: 'receipt' })}
        >
          <Icon name="receipt" />
          {t`A receipt`}
        </FilePicker>
      </li>
      <li>
        <Link to="/leases/new" className="box-tile" onClick={onClose}>
          <Icon name="document" />
          {t`A signed lease`}
        </Link>
      </li>
      <li>
        <FilePicker
          className="box-tile"
          accept=".csv,text/csv"
          isMultiple
          onPick={(files) => onBring({ files, as: 'statement' })}
        >
          <Icon name="bills" />
          {t`A file from your bank`}
        </FilePicker>
      </li>
    </ul>
  );
}

interface WhatIsItProps {
  brought: Brought;
  bringer: Bringer;
  books: Books | null;
  clusters: Cluster[];
  onBring: (brought: Brought | null) => void;
  onClose: () => void;
}

/** Asks only what a file can't say itself: what it is, and which rentals it's for. */
export function WhatIsIt(props: WhatIsItProps) {
  const { brought, bringer, clusters, onBring, onClose } = props;
  const { files, as } = brought;
  const navigate = useNavigate();
  const canRead = useRead('get_receipt_reading').data?.reading;
  const isOne = files.length === 1;
  const readIt = () => {
    carry('lease', files);
    onClose();
    navigate('/leases/new');
  };
  return (
    <div className="box-files">
      <p className="box-title">{isOne ? files[0]?.name : plural(files.length, 'file')}</p>
      <p className="soft">
        {as !== null ? t`Which rentals is this for?` : isOne ? t`What is it?` : t`What are they?`}
      </p>
      <div className="box-do">
        {as !== null &&
          clusters.map(({ id, name }) => (
            <button
              key={id}
              type="button"
              className="button quiet"
              disabled={bringer.isBusy}
              onClick={() => bringer.bring(as, files, id)}
            >
              {name}
            </button>
          ))}
        {as === null && (
          <button
            type="button"
            className="button"
            disabled={bringer.isBusy}
            onClick={() => onBring({ files, as: 'receipt' })}
          >
            {bringer.isBusy ? t`Uploading…` : isOne ? t`A receipt` : t`Receipts`}
          </button>
        )}
        {as === null && canRead && (
          <button type="button" className="button quiet" disabled={bringer.isBusy} onClick={readIt}>
            {t`A signed lease`}
          </button>
        )}
      </div>
      <Problem error={bringer.error} />
      {as === null && <KeepWith {...props} />}
      <button type="button" className="text-button" onClick={() => onBring(null)}>{t`Never mind`}</button>
    </div>
  );
}

/** For a photo of a rental, or a paper that belongs to it. */
function KeepWith({ brought: { files }, bringer, books, onClose }: WhatIsItProps) {
  const [propertyId, setPropertyId] = useState('');
  const place = books?.places.find((one) => one.propertyId === propertyId);
  const clusterId = place?.clusterId ?? '';
  // Starts over for another rental. For the same one, what arrived already doesn't go up twice.
  const keepEach = useMemo(
    () => keepingEach(async (file) => (await upload(file, { clusterId, propertyId, kind: kindOf(file) })).id),
    [clusterId, propertyId],
  );
  const keep = useAction(async () => {
    if (!place) return;
    const ids = await keepEach(files);
    noteDone({
      words: t`Kept with ${place.name}.`,
      undo: takeBackEach(ids, (fileId) => op('delete_file', { fileId })),
      to: `/properties/${propertyId}`,
      ids,
    });
  });
  if (!books || books.places.length === 0) return null;
  const submit = async (event: FormEvent) => {
    event.preventDefault();
    if (await keep.run()) onClose();
  };
  return (
    <form className="box-keep" onSubmit={submit}>
      <label htmlFor="box-keep-with">{t`Or keep it with a rental`}</label>
      <select
        id="box-keep-with"
        className="input"
        required
        value={propertyId}
        onChange={(event) => setPropertyId(event.target.value)}
      >
        <option value="" disabled>{t`Choose one`}</option>
        {books.places.map((place) => (
          <option key={place.propertyId} value={place.propertyId}>
            {place.name}
          </option>
        ))}
      </select>
      <button type="submit" className="button quiet" disabled={bringer.isBusy || keep.isBusy}>
        {keep.isBusy ? t`Uploading…` : t`Keep it`}
      </button>
      <Problem error={keep.error} />
    </form>
  );
}
