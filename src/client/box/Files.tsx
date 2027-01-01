import { type FormEvent, useRef, useState } from 'react';
import { Link, useNavigate } from 'react-router';
import type { Cluster } from '../../shared/records.ts';
import { plural, t } from '../../shared/translate.ts';
import { useAccount } from '../account.tsx';
import { type ApiError, op } from '../api.ts';
import { carry } from '../carried.ts';
import { refresh, refreshSoon, useAction, useRead } from '../data.ts';
import { isStatement } from '../dropped-files.ts';
import { noteDone } from '../just-done.ts';
import { bankPath } from '../links.ts';
import { type Keeping, keepingEach, takeBackEach } from '../many.ts';
import { keepAndSend } from '../take-receipts.ts';
import { canTakePhoto } from '../ui/CameraOrFile.tsx';
import { Problem } from '../ui/Field.tsx';
import { ACCEPTED_PHOTOS, FilePicker } from '../ui/FilePicker.tsx';
import { Shelf, Standing } from '../ui/Shelf.tsx';
import '../ui/shelf.css';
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

/** What comes as a photo or as a file. */
export function FileTiles({ isBusy, onBring, onClose }: FileTilesProps) {
  const hasCamera = canTakePhoto();
  const receipts = {
    className: 'on-shelf',
    isBusy,
    onPick: (files: File[]) => onBring({ files, as: 'receipt' }),
  };
  return (
    <section>
      <h3>{t`Bring in`}</h3>
      <Shelf>
        {hasCamera && (
          <li>
            <FilePicker {...receipts} isCamera accept={ACCEPTED_PHOTOS}>
              <Standing thing="phone" label={t`Snap a receipt`} />
            </FilePicker>
          </li>
        )}
        <li>
          <FilePicker {...receipts} isMultiple>
            {hasCamera ? (
              <Standing thing="receipt" label={t`A saved receipt`} />
            ) : (
              <Standing thing="phone" label={t`A receipt`} />
            )}
          </FilePicker>
        </li>
        <li>
          <Link to="/leases/new" className="on-shelf" onClick={onClose}>
            <Standing thing="papers" label={t`A signed lease`} />
          </Link>
        </li>
        <li>
          <FilePicker
            className="on-shelf"
            accept=".csv,text/csv"
            isMultiple
            onPick={(files) => onBring({ files, as: 'statement' })}
          >
            <Standing thing="bank" label={t`A file from your bank`} />
          </FilePicker>
        </li>
      </Shelf>
    </section>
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
  const kept = useRef<{ propertyId: string; keeping: Keeping<string> } | null>(null);
  /** Goes on where it stopped, when the signal was gone halfway. */
  const cleanUp = useRef(async () => {});
  const keep = useAction(async () => {
    const place = books?.places.find((one) => one.propertyId === propertyId);
    if (!place) return;
    const { clusterId, name } = place;
    const remove = (fileId: string) => op('delete_file', { fileId });
    if (kept.current && kept.current.propertyId !== propertyId) {
      // Some got to another rental before somebody changed their mind.
      const [before, takeBack] = [cleanUp.current, takeBackEach(kept.current.keeping.arrived(), remove)];
      cleanUp.current = async () => {
        await before();
        await takeBack();
      };
      kept.current = null;
    }
    await cleanUp.current();
    kept.current ??= {
      propertyId,
      keeping: keepingEach(
        async (file) => (await upload(file, { clusterId, propertyId, kind: kindOf(file) })).id,
      ),
    };
    const { keeping } = kept.current;
    const tell = () => {
      const ids = keeping.arrived();
      if (ids.length === 0) return;
      const isAll = ids.length === files.length;
      noteDone({
        words: isAll ? t`Kept with ${name}.` : t`Kept ${ids.length} of ${files.length} with ${name}.`,
        undo: takeBackEach(ids, remove),
        to: `/properties/${propertyId}`,
        ids,
      });
    };
    try {
      await keeping.send(files);
    } catch (error) {
      await refresh();
      throw error;
    } finally {
      tell();
    }
  }, refreshSoon);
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
