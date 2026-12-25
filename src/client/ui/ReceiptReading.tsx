import { useEffect, useState } from 'react';
import type { ReceiptRead, ReceiptReading } from '../../shared/receipt-reading.ts';
import type { ListedFile } from '../../shared/records.ts';
import { t } from '../../shared/translate.ts';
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
    <Section title={t`Reading receipts and labels`}>
      <label className="check">
        <input
          type="checkbox"
          checked={isOn === true}
          disabled={answer.isBusy}
          onChange={(event) => answer.run(event.target.checked)}
        />
        {t`Read them and fill in the form`}
      </label>
      <p className="hint">{t`Each receipt in your mailbox, and each label you take a photo of for the house book, goes to Claude, an AI made by Anthropic, which doesn’t train on it. You look over what it found before it counts.`}</p>
      {isOn && left !== null && perMonth !== null && (
        <p className="hint">{tx`${left} of ${perMonth} left this month.`}</p>
      )}
      {isOn === false && (
        <p className="hint">{t`The ones you add stay here, even if someone you share with has theirs read.`}</p>
      )}
      <Problem error={answer.error} />
    </Section>
  );
}

/** Kept outside the page, so that leaving it and coming back doesn't send a receipt twice. */
const underway = new Map<string, Promise<ReceiptRead>>();

function readOnce(fileId: string): Promise<ReceiptRead> {
  const known = underway.get(fileId);
  if (known) return known;
  const reading = op<ReceiptRead>('read_receipt', { fileId }).finally(() => underway.delete(fileId));
  underway.set(fileId, reading);
  return reading;
}

type Outcome = { read: ReceiptRead; error?: never } | { read?: never; error: ApiError };

export interface Reader {
  isReading: boolean;
  read: ReceiptRead | null;
  error: ApiError | undefined;
  tryAgain: () => void;
}

/** Has the receipt on the screen read, and then the one after it, so that it's ready when its turn comes. */
export function useReceiptReader(
  reading: ReceiptReading | null | undefined,
  current: ListedFile | undefined,
  following: ListedFile | undefined,
  onSettled: () => void,
): Reader {
  const [outcomes, setOutcomes] = useState<Record<string, Outcome>>({});
  const isOn = reading?.isOn === true && reading.left !== 0;
  const isWaiting = (file: ListedFile | undefined) => file?.read === null && !outcomes[file.id];
  const nextId = isOn ? [current, following].find(isWaiting)?.id : undefined;

  useEffect(() => {
    if (nextId === undefined) return;
    let hasLeft = false;
    const settle = (outcome: Outcome) => {
      if (hasLeft) return;
      setOutcomes((before) => ({ ...before, [nextId]: outcome }));
      onSettled();
    };
    readOnce(nextId).then(
      (read) => settle({ read }),
      (thrown) => settle({ error: asApiError(thrown) }),
    );
    return () => {
      hasLeft = true;
    };
  }, [nextId, onSettled]);

  const outcome = current && outcomes[current.id];
  return {
    isReading: isOn && isWaiting(current),
    read: current?.read ?? outcome?.read ?? null,
    error: outcome?.error,
    tryAgain: () => current && setOutcomes(({ [current.id]: _, ...others }) => others),
  };
}

/** Trying again can't change these. */
const FINAL = ['limit_reached', 'forbidden'];

interface ReadingNoteProps {
  reader: Reader;
  reading: ReceiptReading | null | undefined;
  hasDoubts: boolean;
}

/** Says where the words in the form came from, or why there are none. */
export function ReadingNote({ reader, reading, hasDoubts }: ReadingNoteProps) {
  const { isReading, read, error, tryAgain } = reader;
  return (
    <div className="reading-note" role="status">
      {isReading && <p>{t`Reading the receipt…`}</p>}
      {read && <p>{wordsFor(read, hasDoubts)}</p>}
      {error && (
        <>
          <p>{error.message}</p>
          {!FINAL.includes(error.code) && (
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
