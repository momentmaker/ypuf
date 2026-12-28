import { type FormEvent, useState } from 'react';
import { dayName } from '../../shared/format.ts';
import { dollars } from '../../shared/money.ts';
import type { LeaseDetail } from '../../shared/records.ts';
import type { RentEntryKind } from '../../shared/rent.ts';
import { t } from '../../shared/translate.ts';
import { op } from '../api.ts';
import { useAction } from '../data.ts';
import { nextPayment, typedPrice } from '../rent.ts';
import { tx } from '../rich.tsx';
import { Field, Problem } from './Field.tsx';

const CHARGES: Record<Exclude<RentEntryKind, 'payment'>, string> = {
  charge: t`Something they owe`,
  late_fee: t`A late fee`,
  credit: t`Something you take off`,
};

interface EntryFormProps {
  lease: LeaseDetail;
  today: string;
  what: 'payment' | 'charge';
  onClose: () => void;
}

export function EntryForm({ lease, today, what, onClose }: EntryFormProps) {
  const isPayment = what === 'payment';
  const [kind, setKind] = useState<keyof typeof CHARGES>('charge');
  const [amount, setAmount] = useState(isPayment ? nextPayment(lease, today) : '');
  const [on, setOn] = useState(today);
  const [note, setNote] = useState('');
  const save = useAction(async () => {
    const fields = { leaseId: lease.id, amount: typedPrice(amount, 'amount'), note: note.trim() || null };
    if (isPayment) await op('record_payment', { ...fields, paidOn: on });
    else await op('add_charge', { ...fields, kind, on });
    onClose();
  });
  const submit = (event: FormEvent) => {
    event.preventDefault();
    void save.run();
  };
  const { lateFee } = lease;
  return (
    <form className="inline-form" onSubmit={submit}>
      {!isPayment && (
        <Field label={t`What is it?`} className="wide">
          {(ids) => (
            <select
              {...ids}
              value={kind}
              onChange={(event) => setKind(event.target.value as keyof typeof CHARGES)}
            >
              {Object.entries(CHARGES).map(([id, label]) => (
                <option key={id} value={id}>
                  {label}
                </option>
              ))}
            </select>
          )}
        </Field>
      )}
      <Field label={t`Amount`}>
        {(ids) => (
          <input
            {...ids}
            className="amount"
            required
            inputMode="decimal"
            placeholder="0.00"
            value={amount}
            // biome-ignore lint/a11y/noAutofocus: the person just opened this form
            autoFocus
            onChange={(event) => setAmount(event.target.value)}
          />
        )}
      </Field>
      <Field label={isPayment ? t`Paid on` : t`Due on`}>
        {(ids) => (
          <input {...ids} type="date" required value={on} onChange={(event) => setOn(event.target.value)} />
        )}
      </Field>
      <Field label={isPayment ? t`How, if you like` : t`What for`}>
        {(ids) => (
          <input
            {...ids}
            maxLength={200}
            placeholder={isPayment ? 'Zelle' : ''}
            required={kind === 'charge' && !isPayment}
            value={note}
            onChange={(event) => setNote(event.target.value)}
          />
        )}
      </Field>
      {!isPayment && kind === 'late_fee' && (
        <p className="hint wide">
          {lateFee
            ? tx`Only if your lease says so. Allowed from ${dayName(lateFee.allowedFrom, today)}. Up to ${dollars(lateFee.most)} counts as reasonable. ${(
                <a href={lateFee.url} target="_blank" rel="noreferrer">
                  {lateFee.cite}
                </a>
              )}`
            : t`Only if your lease says so. Check what your state allows.`}
        </p>
      )}
      <div className="form-actions">
        <button type="submit" className="button" disabled={save.isBusy}>
          {save.isBusy ? t`Saving…` : t`Add it`}
        </button>
        <button type="button" className="text-button" onClick={onClose}>{t`Cancel`}</button>
      </div>
      <Problem error={save.error} />
    </form>
  );
}
