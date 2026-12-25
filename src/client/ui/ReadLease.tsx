import type { ReactNode } from 'react';
import { type LeaseRead, MOST_LEASE_PHOTOS } from '../../shared/lease-reading.ts';
import type { FileRecord } from '../../shared/records.ts';
import { t } from '../../shared/translate.ts';
import { ApiError, op } from '../api.ts';
import { useAction, useRead } from '../data.ts';
import { sendAll } from '../many.ts';
import { useSite } from '../site.tsx';
import { upload } from '../uploads.ts';
import { Problem } from './Field.tsx';
import { FilePicker } from './FilePicker.tsx';
import './read-lease.css';

export interface ReadPaper {
  read: LeaseRead;
  /** The PDF, or the photos in the order of the pages. They go with the lease once it's added. */
  files: FileRecord[];
}

interface ReadLeaseProps {
  clusterId: string;
  propertyId: string;
  onRead: (paper: ReadPaper) => void;
  /** What came of it, once one was read. */
  children?: ReactNode;
}

const MADE_UP_LEASE = '/demo/old-lease.pdf';

async function madeUpLease(): Promise<File> {
  const response = await fetch(MADE_UP_LEASE);
  return new File([await response.blob()], 'Old lease, Unit C.pdf', { type: 'application/pdf' });
}

/** A phone calls them all something like "IMG_4501.jpg". */
const asPages = (photos: File[]): File[] =>
  photos.map((photo, i) => {
    const ending = /\.\w+$/.exec(photo.name)?.[0] ?? '';
    return new File([photo], `Lease, page ${i + 1}${ending}`, { type: photo.type });
  });

/** Choosing the file is the yes for that one, so what happens to it is said before. */
export function ReadLease({ clusterId, propertyId, onRead, children }: ReadLeaseProps) {
  const isDemo = useSite()?.isDemo === true;
  const { data } = useRead('get_receipt_reading');
  const reading = useAction(
    async (picked: File[] | null) => {
      const chosen = picked ?? [await madeUpLease()];
      if (chosen.length > MOST_LEASE_PHOTOS) {
        throw new ApiError(
          'invalid_input',
          t`Up to ${MOST_LEASE_PHOTOS} photos. Leave out pages without names, dates, or amounts.`,
        );
      }
      const pages = chosen.length > 1 ? asPages(chosen) : chosen;
      const files = await sendAll(pages, (file) => upload(file, { clusterId, propertyId, kind: 'document' }));
      const read = await op<LeaseRead>('read_lease', { fileIds: files.map(({ id }) => id) });
      onRead({ read, files });
    },
    async () => {},
  );
  if (!data?.reading && !isDemo) return null;
  const isDone = children !== undefined;
  const isUsedUp = data?.reading?.left === 0;
  return (
    <section className="read-lease" aria-label={t`Read a signed lease`}>
      {isDone ? (
        children
      ) : (
        <>
          <h2>{t`Have a signed lease already?`}</h2>
          <p>{t`Add the PDF, or photos of its pages, and ypuf fills this in. You look it over before it counts.`}</p>
          <p className="soft">
            {isDemo
              ? t`The demo has a made-up lease to try. Claude read it once before, and nothing goes out from here.`
              : t`The whole lease goes to Claude, an AI made by Anthropic, which doesn’t train on it. ypuf only takes what this form asks for, and leaves out ID, birthday, and bank numbers.`}
          </p>
        </>
      )}
      {isDemo && !isDone && (
        <button
          type="button"
          className="button quiet"
          disabled={reading.isBusy}
          onClick={() => reading.run(null)}
        >
          {reading.isBusy ? t`Reading the lease…` : t`Read the made-up lease`}
        </button>
      )}
      {!isDemo && !isUsedUp && (
        <FilePicker
          className={isDone ? 'text-button' : 'button quiet'}
          isBusy={reading.isBusy}
          busyWords={t`Reading your lease… about 20 seconds`}
          isMultiple
          onPick={reading.run}
        >
          {isDone ? t`Read another one` : t`Read my lease`}
        </FilePicker>
      )}
      {isUsedUp && !isDone && <p>{t`ypuf has read all it can for you this month. It goes on next month.`}</p>}
      <Problem error={reading.error} />
    </section>
  );
}
