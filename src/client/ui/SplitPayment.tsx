import { type FormEvent, useState } from 'react';
import type { CategoryId } from '../../shared/categories.ts';
import { IRS_PAGES } from '../../shared/irs.ts';
import type { Expense, ExpenseName } from '../../shared/records.ts';
import { op } from '../api.ts';
import { useAction, useRead } from '../data.ts';
import { type Draft, toPropertyId, typedAmount, typeName } from '../draft.ts';
import {
  emptyPart,
  leftToSplit,
  mortgageParts,
  partOf,
  partsLikeLast,
  splitProgress,
  startSplit,
  type TypedPart,
  toParts,
} from '../split.ts';
import { DialogButton } from './DialogButton.tsx';
import { CategorySelect, NameInput, type PropertyChoice, PropertySelect } from './ExpenseInputs.tsx';
import { Field, Problem } from './Field.tsx';
import './split.css';

export interface SplitDone {
  /** The first part. A receipt on any part counts for all of them. */
  id: string;
  spentOn: string;
  propertyId: string | null;
  amount: string;
  vendor: string | null;
}

interface SplitPaymentProps {
  clusterId: string;
  properties: PropertyChoice[];
  past: Expense[];
  /** What is typed so far. */
  draft: Draft;
  /** Set when the payment is in the books already. */
  expense?: Expense;
  onDone: (done: SplitDone) => Promise<unknown> | undefined;
}

/** One payment that covers several things, such as a mortgage payment. */
export function SplitPayment(props: SplitPaymentProps) {
  const { draft, past, expense } = props;
  const paymentId = expense?.paymentId;
  return (
    <DialogButton
      label={paymentId ? 'Change the split' : 'Split it'}
      title="Split a payment"
      dialogClass="split-dialog"
    >
      {(close) =>
        paymentId ? (
          <SavedSplit {...props} paymentId={paymentId} onClose={close} />
        ) : (
          <SplitForm
            {...props}
            start={partsLikeLast(draft.vendor, past) ?? startSplit(draft)}
            onClose={close}
          />
        )
      }
    </DialogButton>
  );
}

function SavedSplit({ paymentId, ...props }: Omit<SplitFormProps, 'start'> & { paymentId: string }) {
  const { data, error } = useRead('list_expenses', { clusterId: props.clusterId, paymentId });
  if (!data) return <Problem error={error} />;
  return <SplitForm {...props} start={data.expenses.map(partOf)} />;
}

const IN_ESCROW: CategoryId[] = ['taxes', 'insurance'];

interface SplitFormProps extends SplitPaymentProps {
  start: TypedPart[];
  onClose: () => void;
}

function SplitForm(props: SplitFormProps) {
  const { clusterId, properties, draft: typed, expense, start, onDone, onClose } = props;
  const { data: names = [] } = useRead('list_expense_names', { clusterId });
  const [payment, setPayment] = useState(() => ({
    ...typed,
    amount: expense?.paymentTotal ?? typed.amount,
  }));
  const [parts, setParts] = useState(start);
  const change = (part: Partial<Draft>) => setPayment((now) => ({ ...now, ...part }));
  const changePart = (part: TypedPart, to: Partial<TypedPart>) =>
    setParts((all) => all.map((one) => (one.key === part.key ? { ...one, ...to } : one)));
  /** The first property that is chosen is the likely one for every part. */
  const chooseProperty = (part: TypedPart, propertyId: string) =>
    setParts((all) =>
      all.map((one) => (one.key === part.key || one.propertyId === '' ? { ...one, propertyId } : one)),
    );
  const propertyId = parts[0]?.propertyId ?? '';

  const progress = splitProgress(payment.amount, parts);
  const left = leftToSplit(payment.amount, parts);
  const empty = parts.filter(({ amount }) => amount.trim() === '');
  const [onlyEmpty] = empty.length === 1 ? empty : [];
  const has = (category: CategoryId) => parts.some((part) => part.category === category);
  const isMortgage = has('mortgage_interest');
  const fewest = expense ? 1 : 2;

  const save = useAction(async () => {
    const amount = typedAmount(payment.amount);
    const { spentOn } = payment;
    const vendor = payment.vendor.trim() || null;
    const sent = { amount, parts: toParts(parts) };
    let id: string;
    if (expense) {
      if (spentOn !== expense.spentOn || vendor !== expense.vendor) {
        await op('update_expense', { expenseId: expense.id, spentOn, vendor });
      }
      ({ id } = await op('split_expense', { expenseId: expense.id, ...sent }));
    } else {
      ({ id } = await op('create_payment', {
        clusterId,
        propertyId: toPropertyId(propertyId),
        spentOn,
        vendor,
        ...sent,
      }));
    }
    await onDone({ id, spentOn, vendor, amount, propertyId: toPropertyId(propertyId) });
    onClose();
  });
  const submit = (event: FormEvent) => {
    event.preventDefault();
    event.stopPropagation();
    void save.run();
  };

  return (
    <form className="split-form" onSubmit={submit}>
      <p>It stays one payment with one receipt. Each part goes on its own tax line.</p>
      <div className="form-row">
        <Field label="Paid to">
          {(ids) => (
            <input
              {...ids}
              maxLength={200}
              value={payment.vendor}
              onChange={(event) => change({ vendor: event.target.value })}
            />
          )}
        </Field>
        <Field label="Date">
          {(ids) => (
            <input
              {...ids}
              type="date"
              required
              value={payment.spentOn}
              onChange={(event) => change({ spentOn: event.target.value })}
            />
          )}
        </Field>
        <Field label="The whole payment">
          {(ids) => (
            <input
              {...ids}
              className="amount"
              required
              inputMode="decimal"
              autoComplete="off"
              placeholder="0.00"
              value={payment.amount}
              onChange={(event) => change({ amount: event.target.value })}
            />
          )}
        </Field>
      </div>
      <ul className="split-parts">
        {parts.map((part, i) => (
          <Part
            key={part.key}
            label={`Part ${i + 1}`}
            part={part}
            properties={properties}
            names={names}
            onChange={(to) => changePart(part, to)}
            onChooseProperty={(id) => chooseProperty(part, id)}
            onRemove={
              parts.length > fewest && (() => setParts((all) => all.filter(({ key }) => key !== part.key)))
            }
          />
        ))}
      </ul>
      <div className="split-more">
        <button
          type="button"
          className="text-button"
          onClick={() => setParts((all) => [...all, emptyPart(propertyId)])}
        >
          Add a part
        </button>
        {!isMortgage && (
          <button type="button" className="text-button" onClick={() => setParts(mortgageParts(propertyId))}>
            It’s a mortgage payment
          </button>
        )}
        <p className="split-left" role="status">
          <span className={progress?.isTooMuch ? 'late' : ''}>{progress?.words}</span>
          {onlyEmpty && left !== null && !progress?.isDone && (
            <button
              type="button"
              className="text-button"
              onClick={() => changePart(onlyEmpty, { amount: left })}
            >
              Put it on {onlyEmpty.name || 'the empty part'}
            </button>
          )}
        </p>
      </div>
      {isMortgage && (
        <p className="hint">
          Your loan statement has the interest and the principal, and they change a little every month.
          {IN_ESCROW.some(has) && (
            <>
              {' '}
              If the lender pays your taxes and insurance for you, only what they really paid out counts, not
              what you set aside.{' '}
              <a href={IRS_PAGES.escrow.url} target="_blank" rel="noreferrer">
                What the IRS says
              </a>
            </>
          )}
        </p>
      )}
      <Problem error={save.error} />
      <div className="choices">
        <button type="submit" className="button" disabled={save.isBusy || !progress?.isDone}>
          {save.isBusy ? 'Saving…' : 'Save the split'}
        </button>
        <button type="button" className="text-button" onClick={onClose}>
          Cancel
        </button>
      </div>
    </form>
  );
}

interface PartProps {
  label: string;
  part: TypedPart;
  properties: PropertyChoice[];
  names: ExpenseName[];
  onChange: (to: Partial<TypedPart>) => void;
  onChooseProperty: (propertyId: string) => void;
  onRemove: (() => void) | false;
}

function Part(props: PartProps) {
  const { label, part, properties, names, onChange, onChooseProperty, onRemove } = props;
  return (
    <li>
      <fieldset>
        <legend className="unseen">{label}</legend>
        <Field label="What for" className="part-name">
          {({ id }) => (
            <NameInput
              id={id}
              names={names}
              value={part.name}
              onChange={(name) => onChange(typeName(part, name, names))}
            />
          )}
        </Field>
        <Field label="Tax line" className="part-line">
          {({ id }) => (
            <CategorySelect
              id={id}
              value={part.category}
              onChange={(category) => onChange({ category, isCategoryGuessed: false })}
            />
          )}
        </Field>
        <Field label="Property" className="part-property">
          {({ id }) => (
            <PropertySelect
              id={id}
              properties={properties}
              value={part.propertyId}
              onChange={onChooseProperty}
            />
          )}
        </Field>
        <Field label="Amount" className="part-amount">
          {(ids) => (
            <input
              {...ids}
              className="amount"
              required
              inputMode="decimal"
              autoComplete="off"
              placeholder="0.00"
              value={part.amount}
              onChange={(event) => onChange({ amount: event.target.value })}
            />
          )}
        </Field>
        {onRemove && (
          <button type="button" className="text-button quiet part-remove" onClick={onRemove}>
            Remove<span className="unseen"> {label.toLowerCase()}</span>
          </button>
        )}
      </fieldset>
    </li>
  );
}
