import { type FormEvent, type ReactNode, useState } from 'react';
import { useNavigate } from 'react-router';
import { daysAfter } from '../../shared/dates.ts';
import { dayName, daysWords, monthName, readAmount } from '../../shared/format.ts';
import { depositLetter } from '../../shared/letters.ts';
import { dollars, fromCents, toCents } from '../../shared/money.ts';
import type { LeaseDetail } from '../../shared/records.ts';
import { t } from '../../shared/translate.ts';
import { op } from '../api.ts';
import { type Action, useAction } from '../data.ts';
import { lastMonth } from '../lease-draft.ts';
import { typedPrice } from '../rent.ts';
import { tx } from '../rich.tsx';
import { Field, Problem } from './Field.tsx';
import { PartMonth } from './PartMonth.tsx';

interface StepProps {
  lease: LeaseDetail;
  today: string;
  onClose: () => void;
}

interface StepFormProps {
  save: Action<[]>;
  label: string;
  onClose: () => void;
  children: ReactNode;
}

function StepForm({ save, label, onClose, children }: StepFormProps) {
  const submit = (event: FormEvent) => {
    event.preventDefault();
    void save.run();
  };
  return (
    <form className="inline-form" onSubmit={submit}>
      {children}
      <div className="form-actions">
        <button type="submit" className="button" disabled={save.isBusy}>
          {save.isBusy ? t`Saving…` : label}
        </button>
        <button type="button" className="text-button" onClick={onClose}>{t`Cancel`}</button>
      </div>
      <Problem error={save.error} />
    </form>
  );
}

const yearAfter = (day: string) => daysAfter(`${Number(day.slice(0, 4)) + 1}${day.slice(4)}`, -1);

export function RenewForm({ lease, today, newRent, onClose }: StepProps & { newRent: string }) {
  const navigate = useNavigate();
  const [startsOn, setStartsOn] = useState(lease.endsOn === null ? today : daysAfter(lease.endsOn, 1));
  const [endsOn, setEndsOn] = useState(yearAfter(startsOn));
  const [rent, setRent] = useState(newRent);
  const save = useAction(async () => {
    const { id } = await op('renew_lease', {
      leaseId: lease.id,
      startsOn,
      endsOn: endsOn || null,
      rent: typedPrice(rent, 'rent'),
    });
    navigate(`/leases/${id}`);
  });
  return (
    <StepForm save={save} label={t`Renew it`} onClose={onClose}>
      <Field label={t`New term starts`}>
        {(ids) => (
          <input
            {...ids}
            type="date"
            required
            value={startsOn}
            onChange={(event) => setStartsOn(event.target.value)}
          />
        )}
      </Field>
      <Field label={t`Ends`} hint={t`Leave empty for month to month.`}>
        {(ids) => (
          <input
            {...ids}
            type="date"
            min={startsOn}
            value={endsOn}
            onChange={(event) => setEndsOn(event.target.value)}
          />
        )}
      </Field>
      <Field label={t`Rent a month`}>
        {(ids) => (
          <input
            {...ids}
            className="amount"
            inputMode="decimal"
            required
            value={rent}
            onChange={(event) => setRent(event.target.value)}
          />
        )}
      </Field>
    </StepForm>
  );
}

export function MoveOutForm({ lease, today, onClose }: StepProps) {
  const [movedOutOn, setMovedOutOn] = useState(today);
  const [address, setAddress] = useState('');
  const [lastRent, setLastRent] = useState('');
  const last = lastMonth(lease, movedOutOn);
  const save = useAction(async () => {
    const forwardingAddress = address.trim() || null;
    const agreed = last && lastRent.trim() !== '' ? { lastRent: typedPrice(lastRent, 'rent') } : {};
    await op('end_lease', { leaseId: lease.id, movedOutOn, ...agreed, forwardingAddress });
    onClose();
  });
  return (
    <StepForm save={save} label={t`Save the move-out`} onClose={onClose}>
      <Field label={t`The day they gave it back`}>
        {(ids) => (
          <input
            {...ids}
            type="date"
            required
            value={movedOutOn}
            onChange={(event) => setMovedOutOn(event.target.value)}
          />
        )}
      </Field>
      <Field label={t`Where to send the deposit`} className="wide">
        {(ids) => (
          <input
            {...ids}
            maxLength={300}
            autoComplete="off"
            value={address}
            onChange={(event) => setAddress(event.target.value)}
          />
        )}
      </Field>
      {last && (
        <PartMonth part={last} typed={lastRent} onChange={setLastRent} fieldClass="wide">
          {last.amount === lease.rent && lease.endsOn !== null
            ? t`They still owe ${dollars(last.amount)} for ${monthName(movedOutOn)}, because the lease runs until ${dayName(lease.endsOn, today)}.`
            : t`${daysWords(last.days)} comes to ${dollars(last.amount)}.`}
        </PartMonth>
      )}
    </StepForm>
  );
}

interface Kept {
  key: string;
  what: string;
  amount: string;
}

const nothingKept = (): Kept => ({ key: crypto.randomUUID(), what: '', amount: '' });

export function DepositForm({ lease, today, sender, onClose }: StepProps & { sender: string }) {
  const [settledOn, setSettledOn] = useState(today);
  const [kept, setKept] = useState<Kept[]>([]);
  const [hasLetter, setLetter] = useState(true);
  const typedCents = kept.reduce((sum, { amount }) => sum + toCents(readAmount(amount) ?? '0'), 0);
  const leftCents = toCents(lease.deposit) - typedCents;
  const change = (key: string, part: Partial<Kept>) =>
    setKept((all) => all.map((one) => (one.key === key ? { ...one, ...part } : one)));
  const save = useAction(async () => {
    const deductions = kept.map(({ what, amount }) => ({ what, amount: typedPrice(amount, 'amount') }));
    await op('settle_deposit', { leaseId: lease.id, settledOn, deductions });
    if (hasLetter) {
      await op('draft_message', {
        leaseId: lease.id,
        ...depositLetter({ lease, sender, today }, deductions),
      });
    }
    onClose();
  });
  return (
    <StepForm save={save} label={t`Settle it`} onClose={onClose}>
      <p className="wide">
        {leftCents < 0
          ? tx`That’s ${<strong>{dollars(fromCents(-leftCents))}</strong>} more than the deposit. Keep ${dollars(lease.deposit)} at most, and add the rest under Rent as something they owe.`
          : tx`Send back ${<strong>{dollars(fromCents(leftCents))}</strong>} of ${dollars(lease.deposit)}. Normal wear is not something you can keep money for.`}
      </p>
      {kept.map(({ key, what, amount }) => (
        <div key={key} className="wide kept">
          <Field label={t`What you keep money for`}>
            {(ids) => (
              <input
                {...ids}
                required
                maxLength={200}
                autoComplete="off"
                value={what}
                // biome-ignore lint/a11y/noAutofocus: the person just added this line
                autoFocus
                onChange={(event) => change(key, { what: event.target.value })}
              />
            )}
          </Field>
          <Field label={t`Amount`}>
            {(ids) => (
              <input
                {...ids}
                className="amount"
                required
                inputMode="decimal"
                placeholder="0.00"
                value={amount}
                onChange={(event) => change(key, { amount: event.target.value })}
              />
            )}
          </Field>
          <button
            type="button"
            className="text-button quiet"
            onClick={() => setKept((all) => all.filter((one) => one.key !== key))}
          >{t`Remove`}</button>
        </div>
      ))}
      <button type="button" className="text-button" onClick={() => setKept((all) => [...all, nothingKept()])}>
        {kept.length === 0 ? t`Keep some of it` : t`Keep something else`}
      </button>
      <Field label={t`Settled on`} className="wide">
        {(ids) => (
          <input
            {...ids}
            type="date"
            required
            value={settledOn}
            onChange={(event) => setSettledOn(event.target.value)}
          />
        )}
      </Field>
      <label className="check wide">
        <input type="checkbox" checked={hasLetter} onChange={(event) => setLetter(event.target.checked)} />
        {t`Write the letter that lists it all, for me to check and send`}
      </label>
    </StepForm>
  );
}
