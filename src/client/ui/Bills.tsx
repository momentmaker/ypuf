import { type FormEvent, useState } from 'react';
import type { CategoryId } from '../../shared/categories.ts';
import { dayName, deadline, isLate, plural, readAmount } from '../../shared/format.ts';
import { dollars } from '../../shared/money.ts';
import type { Bill } from '../../shared/records.ts';
import { ApiError, op } from '../api.ts';
import { useAction, useRead } from '../data.ts';
import { Confirm } from './Confirm.tsx';
import { CategorySelect } from './ExpenseInputs.tsx';
import { Field, Problem } from './Field.tsx';
import { LitWindow } from './Icon.tsx';
import { Section } from './Section.tsx';

const USUAL_BILLS: Record<string, CategoryId> = {
  'Property tax': 'taxes',
  Insurance: 'insurance',
  'HOA dues': 'other',
  Utilities: 'utilities',
};

export function amountOrNull(typed: string): string | null {
  if (typed.trim() === '') return null;
  const amount = readAmount(typed);
  if (amount === null) throw new ApiError('invalid_input', 'Write the amount like 45.10.');
  return amount;
}

interface BillsProps {
  clusterId: string;
  propertyId: string;
  today: string;
  canWrite: boolean;
  /** The bills that have the house's light on. */
  dueSoon: string[];
}

export function Bills({ clusterId, propertyId, today, canWrite, dueSoon }: BillsProps) {
  const { data: bills, error } = useRead('list_bills', { clusterId, propertyId });
  const [open, setOpen] = useState<string | null>(null);
  const close = () => setOpen(null);
  const unpaid = bills?.filter((bill) => bill.expenseId === null) ?? [];
  const paid = bills?.filter((bill) => bill.expenseId !== null).reverse() ?? [];
  return (
    <Section
      id="bills"
      title="Bills"
      action={
        canWrite &&
        open !== 'new' && (
          <button type="button" className="text-button" onClick={() => setOpen('new')}>
            Add a bill
          </button>
        )
      }
    >
      <Problem error={error} />
      {open === 'new' && <BillForm propertyId={propertyId} onClose={close} />}
      {bills && unpaid.length === 0 && open !== 'new' && <p className="nothing">Nothing to pay.</p>}
      <ul className="rows">
        {unpaid.map((bill) => (
          <li key={bill.id}>
            {open === `edit ${bill.id}` ? (
              <BillForm propertyId={propertyId} bill={bill} onClose={close} />
            ) : (
              <>
                <div className="row">
                  {dueSoon.includes(bill.id) && <LitWindow />}
                  <span className="grow">
                    <span className="name">{bill.title}</span>
                    <span className={isLate(bill.dueOn, today) ? 'late' : 'soft'}>
                      {deadline(bill.dueOn, today)}
                    </span>
                  </span>
                  <span className="number">
                    {bill.amount === null ? <span className="soft">Not in yet</span> : dollars(bill.amount)}
                  </span>
                  {canWrite && open !== `pay ${bill.id}` && (
                    <span className="row-actions">
                      <button
                        type="button"
                        className={dueSoon.includes(bill.id) ? 'do' : 'text-button'}
                        onClick={() => setOpen(`pay ${bill.id}`)}
                        aria-label={`Mark as paid: ${bill.title}`}
                      >
                        Mark as paid
                      </button>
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
                  <span className="soft">was due {dayName(bill.dueOn, today)}</span>
                </span>
                <span className="number">{bill.amount === null ? '' : dollars(bill.amount)}</span>
              </li>
            ))}
          </ul>
        </details>
      )}
    </Section>
  );
}

function PayForm({ bill, today, onClose }: { bill: Bill; today: string; onClose: () => void }) {
  const [amount, setAmount] = useState(bill.amount ?? '');
  const [paidOn, setPaidOn] = useState(today);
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

function BillForm({ propertyId, bill, onClose }: { propertyId: string; bill?: Bill; onClose: () => void }) {
  const [title, setTitle] = useState(bill?.title ?? '');
  const [category, setCategory] = useState<CategoryId | ''>(bill?.category ?? '');
  const [amount, setAmount] = useState(bill?.amount ?? '');
  const [dueOn, setDueOn] = useState(bill?.dueOn ?? '');
  const save = useAction(async () => {
    const fields = { title, category, dueOn, amount: amountOrNull(amount) };
    if (bill) await op('update_bill', { billId: bill.id, ...fields });
    else await op('create_bill', { propertyId, ...fields });
    onClose();
  });
  const submit = (event: FormEvent) => {
    event.preventDefault();
    void save.run();
  };
  return (
    <form className="inline-form" onSubmit={submit}>
      <Field label="What is it for?" className="wide">
        {(ids) => (
          <>
            <input
              {...ids}
              required
              maxLength={200}
              list="usual-bills"
              autoComplete="off"
              value={title}
              // biome-ignore lint/a11y/noAutofocus: the person just opened this form
              autoFocus
              onChange={(event) => {
                setTitle(event.target.value);
                setCategory(USUAL_BILLS[event.target.value] ?? category);
              }}
            />
            <datalist id="usual-bills">
              {Object.keys(USUAL_BILLS).map((usual) => (
                <option key={usual} value={usual} />
              ))}
            </datalist>
          </>
        )}
      </Field>
      <Field label="Tax line">
        {({ id }) => <CategorySelect id={id} value={category} onChange={setCategory} />}
      </Field>
      <Field label="Due">
        {(ids) => (
          <input
            {...ids}
            type="date"
            required
            value={dueOn}
            onChange={(event) => setDueOn(event.target.value)}
          />
        )}
      </Field>
      <Field label="Amount, if you know it">
        {(ids) => (
          <input
            {...ids}
            className="amount"
            inputMode="decimal"
            placeholder="0.00"
            value={amount}
            onChange={(event) => setAmount(event.target.value)}
          />
        )}
      </Field>
      <div className="form-actions">
        <button type="submit" className="button" disabled={save.isBusy}>
          {save.isBusy ? 'Saving…' : bill ? 'Save' : 'Add it'}
        </button>
        <button type="button" className="text-button" onClick={onClose}>
          Cancel
        </button>
        {bill && (
          <Confirm
            label="Delete"
            question={`Delete “${bill.title}”?`}
            yes="Delete it"
            onYes={() => op('delete_bill', { billId: bill.id })}
          >
            ypuf will stop reminding you about it.
          </Confirm>
        )}
      </div>
      <Problem error={save.error} />
    </form>
  );
}
