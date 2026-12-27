import { type ReactNode, useState } from 'react';
import type { LeaseRead } from '../../shared/lease-reading.ts';
import { plural, t } from '../../shared/translate.ts';
import { readLease } from '../api.ts';
import { useCarried } from '../carried.ts';
import { useAction, useRead } from '../data.ts';
import { inPageOrder } from '../file-names.ts';
import { type LeasePages, pagesOf } from '../lease-pages.ts';
import { useSite } from '../site.tsx';
import { Problem } from './Field.tsx';
import { FilePicker } from './FilePicker.tsx';
import './read-lease.css';

export interface ReadPaper extends LeasePages {
  read: LeaseRead;
  /** What they picked. It's only stored together with the lease. */
  files: File[];
}

interface ReadLeaseProps {
  onRead: (paper: ReadPaper) => void;
  /** Nobody should add the lease before its paper is there. */
  onBusy: (isBusy: boolean) => void;
  /** What came of it, once one was read. */
  children?: ReactNode;
}

const namesOfFiles = (files: File[]): string =>
  files.length === 1 ? (files[0]?.name ?? '') : plural(files.length, 'file');

const MADE_UP_LEASE = '/demo/old-lease.pdf';

async function madeUpLease(): Promise<File> {
  const response = await fetch(MADE_UP_LEASE);
  return new File([await response.blob()], 'Old lease, Unit C.pdf', { type: 'application/pdf' });
}

/** Choosing the file is the yes for that one, so what happens to it is said before. */
export function ReadLease({ onRead, onBusy, children }: ReadLeaseProps) {
  const isDemo = useSite()?.isDemo === true;
  const { data } = useRead('get_receipt_reading');
  /** Picked somewhere else, before anything said where they go. */
  const [waiting, setWaiting] = useState<File[]>([]);
  useCarried('lease', setWaiting);
  const reading = useAction(async (picked: File[] | null) => {
    onBusy(true);
    try {
      const files = picked ? inPageOrder(picked) : [await madeUpLease()];
      const { pages, leftOut } = await pagesOf(files);
      onRead({ read: await readLease(pages), pages, leftOut, files });
      setWaiting([]);
    } finally {
      onBusy(false);
    }
  });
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
      {!isDemo && !isUsedUp && waiting.length > 0 && (
        <button
          type="button"
          className="button"
          disabled={reading.isBusy}
          onClick={() => reading.run(waiting)}
        >
          {reading.isBusy ? t`Reading your lease… about 20 seconds` : t`Read ${namesOfFiles(waiting)}`}
        </button>
      )}
      {!isDemo && !isUsedUp && !(waiting.length > 0 && reading.isBusy) && (
        <FilePicker
          className={isDone || waiting.length > 0 ? 'text-button' : 'button quiet'}
          isBusy={reading.isBusy}
          busyWords={t`Reading your lease… about 20 seconds`}
          isMultiple
          onPick={reading.run}
        >
          {isDone || waiting.length > 0 ? t`Read another one` : t`Read my lease`}
        </FilePicker>
      )}
      {isUsedUp && !isDone && <p>{t`ypuf has read all it can for you this month. It goes on next month.`}</p>}
      <Problem error={reading.error} />
    </section>
  );
}
