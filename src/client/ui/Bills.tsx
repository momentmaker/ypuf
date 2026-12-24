import { useState } from 'react';
import { dayName, isLate, plural } from '../../shared/format.ts';
import { dollars } from '../../shared/money.ts';
import type { Bill } from '../../shared/records.ts';
import { op } from '../api.ts';
import { amountOrNull, billWords, splitWords } from '../bills.ts';
import { useAction, useRead } from '../data.ts';
import { BillForm } from './BillForm.tsx';
import type { PropertyChoice } from './ExpenseInputs.tsx';
import { Field, Problem } from './Field.tsx';
import { LitWindow } from './Icon.tsx';
import { Section } from './Section.tsx';

interface BillsProps {
  clusterId: string;
  propertyId: string;
  today: string;
  canWrite: boolean;
  /** The bills that have the house's light on. */
  dueSoon: string[];
}

/** One property's bills. */
export function Bills({ clusterId, propertyId, today, canWrite, dueSoon }: BillsProps) {
  const { data: bills, error } = useRead('list_bills', { clusterId, propertyId });
  const [isAdding, setAdding] = useState(false);
  return (
    <Section
      id="bills"
      title="Bills"
      action={
        canWrite &&
        !isAdding && (
          <button type="button" className="text-button" onClick={() => setAdding(true)}>
            Add a bill
          </button>
        )
      }
    >
      <Problem error={error} />
      {isAdding && (
        <BillForm clusterId={clusterId} propertyId={propertyId} onClose={() => setAdding(false)} />
      )}
      {bills && (
        <BillRows bills={bills} today={today} canWrite={canWrite} dueSoon={dueSoon} isQuiet={isAdding} />
      )}
    </Section>
  );
}

interface BillRowsProps {
  bills: Bill[];
  today: string;
  canWrite: boolean;
  dueSoon: string[];
  /** Says nothing when there are none. */
  isQuiet?: boolean;
  /** Names the property on each row. Leave out on that property's own page. */
  properties?: PropertyChoice[] | undefined;
}

export function BillRows({ bills, today, canWrite, dueSoon, isQuiet, properties }: BillRowsProps) {
  const [open, setOpen] = useState<string | null>(null);
  const close = () => setOpen(null);
  const unpaid = bills.filter((bill) => bill.expenseId === null);
  const paid = bills.filter((bill) => bill.expenseId !== null).reverse();
  const placeOf = ({ propertyId }: Bill): string | null =>
    properties ? (properties.find(({ id }) => id === propertyId)?.name ?? 'Every property') : null;
  return (
    <>
      {unpaid.length === 0 && !isQuiet && <p className="nothing">Nothing to pay.</p>}
      <ul className="rows">
        {unpaid.map((bill) => (
          <li key={bill.id}>
            {open === `edit ${bill.id}` ? (
              <BillForm
                clusterId={bill.clusterId}
                propertyId={bill.propertyId ?? ''}
                bill={bill}
                onClose={close}
              />
            ) : (
              <>
                <div className="row">
                  {dueSoon.includes(bill.id) && <LitWindow />}
                  <span className="grow">
                    <span className="name">{bill.title}</span>
                    {properties && <span className="soft">{placeOf(bill)}</span>}
                    <span className={isLate(bill.dueOn, today) && !bill.paysItself ? 'late' : 'soft'}>
                      {billWords(bill, today)}
                    </span>
                  </span>
                  <span className="number">
                    {bill.amount === null ? <span className="soft">Not in yet</span> : dollars(bill.amount)}
                  </span>
                  {canWrite && open !== `pay ${bill.id}` && (
                    <span className="row-actions">
                      {!bill.paysItself && (
                        <button
                          type="button"
                          className={dueSoon.includes(bill.id) ? 'do' : 'text-button'}
                          onClick={() => setOpen(`pay ${bill.id}`)}
                          aria-label={`Mark as paid: ${bill.title}`}
                        >
                          Mark as paid
                        </button>
                      )}
                      <button
                        type="button"
                        className="text-button quiet"
                        onClick={() => setOpen(`edit ${bill.id}`)}
                        aria-label={`Edit ${bill.title}`}
                      >
                        Edit
                      </button>
                    </span>
                  )}
                </div>
                {open === `pay ${bill.id}` && <PayForm bill={bill} today={today} onClose={close} />}
              </>
            )}
          </li>
        ))}
      </ul>
      {paid.length > 0 && (
        <details className="more">
          <summary>{plural(paid.length, 'paid bill')}</summary>
          <ul className="rows">
            {paid.map((bill) => (
              <li key={bill.id} className="row">
                <span className="grow">
                  <span className="name">{bill.title}</span>
                  <span className="soft">
                    {properties && `${placeOf(bill)}, `}was due {dayName(bill.dueOn, today)}
                  </span>
                </span>
                <span className="number">{bill.amount === null ? '' : dollars(bill.amount)}</span>
              </li>
            ))}
          </ul>
        </details>
      )}
    </>
  );
}

function PayForm({ bill, today, onClose }: { bill: Bill; today: string; onClose: () => void }) {
  const [amount, setAmount] = useState(bill.amount ?? '');
  const [paidOn, setPaidOn] = useState(today);
  const split = splitWords(bill, amount);
  const pay = useAction(async () => {
    const paidAmount = amountOrNull(amount);
    await op('pay_bill', { billId: bill.id, paidOn, ...(paidAmount === null ? {} : { amount: paidAmount }) });
    onClose();
  });
  return (
    <form
      className="inline-form"
      onSubmit={(event) => {
        event.preventDefault();
        void pay.run();
      }}
    >
      <Field label="Amount paid">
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
      <Field label="Paid on">
        {(ids) => (
          <input
            {...ids}
            type="date"
            required
            value={paidOn}
            onChange={(event) => setPaidOn(event.target.value)}
          />
        )}
      </Field>
      {split && <p className="hint">That’s {split}.</p>}
      <div className="form-actions">
        <button type="submit" className="button" disabled={pay.isBusy}>
          {pay.isBusy ? 'Saving…' : 'Mark as paid'}
        </button>
        <button type="button" className="text-button" onClick={onClose}>
          Cancel
        </button>
      </div>
      <Problem error={pay.error} />
    </form>
  );
}
