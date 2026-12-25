import { useEffect, useRef, useState } from 'react';
import type { ReceiptRead, ReceiptReading } from '../../shared/receipt-reading.ts';
import type { ListedFile } from '../../shared/records.ts';
import { plural, t } from '../../shared/translate.ts';
import { type ApiError, op } from '../api.ts';
import { asApiError, useAction, useRead } from '../data.ts';
import type { Doubt } from '../receipt-draft.ts';
import { tx } from '../rich.tsx';
import { Problem } from './Field.tsx';
import { LitWindow } from './Icon.tsx';
import { Section } from './Section.tsx';

const choose = (isOn: boolean) => op('set_receipt_reading', { isOn });

/** Asks once. Settings has the same choice for later. */
export function OfferReading() {
  const { data } = useRead('get_receipt_reading');
  const answer = useAction(choose);
  if (!data?.reading || data.reading.isOn !== null) return null;
  return (
    <Section title={t`Want these filled in for you?`}>
      <p>{t`ypuf can read your receipts and fill in the store, date, amount, and tax line. You look it over before it counts.`}</p>
      <p className="soft after">{t`It sends each receipt to Claude, an AI made by Anthropic, which doesn’t train on it. You can turn this off in Settings.`}</p>
      <div className="form-actions after">
        <button
          type="button"
          className="button quiet"
          disabled={answer.isBusy}
          onClick={() => answer.run(true)}
        >{t`Read my receipts`}</button>
        <button
          type="button"
          className="text-button"
          disabled={answer.isBusy}
          onClick={() => answer.run(false)}
        >{t`No, I’ll type them in`}</button>
      </div>
      <Problem error={answer.error} />
    </Section>
  );
}

/** For Settings. Shows nothing where nobody set it up. */
export function ReadingChoice() {
  const { data } = useRead('get_receipt_reading');
  const answer = useAction(choose);
  if (!data?.reading) return null;
  const { isOn, left, perMonth } = data.reading;
  return (
    <Section title={t`Reading receipts`}>
      <label className="check">
        <input
          type="checkbox"
          checked={isOn === true}
          disabled={answer.isBusy}
          onChange={(event) => answer.run(event.target.checked)}
        />
        {t`Read my receipts and fill in the form`}
      </label>
      <p className="hint">{t`Each receipt in your mailbox goes to Claude, an AI made by Anthropic, which doesn’t train on it. You look over what it found before it counts.`}</p>
      {isOn && left !== null && perMonth !== null && (
        <p className="hint">{tx`${left} of ${plural(perMonth, 'receipt')} left this month.`}</p>
      )}
      <Problem error={answer.error} />
    </Section>
  );
}

interface Reader {
  isReading: boolean;
  error: ApiError | undefined;
  tryAgain: () => void;
}

/** Has the receipt on the screen read, and then the one after it, so that it's ready when its turn comes. */
export function useReceiptReader(
  reading: ReceiptReading | null | undefined,
  current: ListedFile | undefined,
  following: ListedFile | undefined,
  onRead: () => void,
): Reader {
  const [errors, setErrors] = useState<Record<string, ApiError>>({});
  const started = useRef(new Set<string>());
  const latestOnRead = useRef(onRead);
  latestOnRead.current = onRead;
  const isOn = reading?.isOn === true && reading.left !== 0;
  const isWaiting = (file: ListedFile | undefined) => file?.read === null && !errors[file.id];
  const nextId = isOn ? [current, following].find(isWaiting)?.id : undefined;

  useEffect(() => {
    if (nextId === undefined || started.current.has(nextId)) return;
    started.current.add(nextId);
    op('read_receipt', { fileId: nextId }).then(
      () => latestOnRead.current(),
      (thrown) => {
        setErrors((before) => ({ ...before, [nextId]: asApiError(thrown) }));
        latestOnRead.current();
      },
    );
  }, [nextId]);

  return {
    isReading: isOn && isWaiting(current),
    error: current && errors[current.id],
    tryAgain: () => {
      if (!current) return;
      started.current.delete(current.id);
      setErrors(({ [current.id]: _, ...others }) => others);
    },
  };
}

interface ReadingNoteProps {
  read: ReceiptRead | null;
  reader: Reader;
  reading: ReceiptReading | null | undefined;
  hasDoubts: boolean;
}

/** Says where the words in the form came from, or why there are none. */
export function ReadingNote({ read, reader, reading, hasDoubts }: ReadingNoteProps) {
  const { isReading, error, tryAgain } = reader;
  return (
    <div className="reading-note" role="status">
      {isReading && <p>{t`Reading the receipt…`}</p>}
      {read && <p>{wordsFor(read, hasDoubts)}</p>}
      {error && (
        <>
          <p>{error.message}</p>
          {error.code !== 'limit_reached' && (
            <button type="button" className="text-button" onClick={tryAgain}>{t`Try again`}</button>
          )}
        </>
      )}
      {!read && !error && reading?.isOn && reading.left === 0 && (
        <p>{t`ypuf has read all the receipts it can for you this month. It goes on next month.`}</p>
      )}
    </div>
  );
}

function wordsFor({ problem }: ReceiptRead, hasDoubts: boolean): string {
  if (problem === 'too_long') return t`This PDF is too long for ypuf to read, so type it in yourself.`;
  if (problem === 'unreadable') return t`ypuf couldn’t make this one out, so type it in yourself.`;
  return hasDoubts
    ? t`Filled in from the receipt. Check what’s marked, then file it.`
    : t`Filled in from the receipt. Look it over, then file it.`;
}

const DOUBT_WORDS: Record<Doubt, string> = { check: t`Check this`, missing: t`Couldn’t find it` };

/** Sits in the label, so that a screen reader says it, too. */
export function DoubtMark({ doubt }: { doubt: Doubt | undefined }) {
  if (!doubt) return null;
  return (
    <span className="doubt">
      <LitWindow />
      {DOUBT_WORDS[doubt]}
    </span>
  );
}
