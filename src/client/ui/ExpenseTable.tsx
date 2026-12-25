import { type FormEvent, type ReactElement, useEffect, useId, useRef, useState } from 'react';
import { CATEGORIES } from '../../shared/categories.ts';
import { dayName, taxLineWords } from '../../shared/format.ts';
import { dollars } from '../../shared/money.ts';
import type { Expense } from '../../shared/records.ts';
import { t } from '../../shared/translate.ts';
import { op } from '../api.ts';
import { useAction } from '../data.ts';
import { type Draft, draftOf, nextDraft, toFields } from '../draft.ts';
import { tx } from '../rich.tsx';
import { Confirm } from './Confirm.tsx';
import { ExpenseInputs, type InputName, type PropertyChoice, TaxLineInputs } from './ExpenseInputs.tsx';
import { Problem } from './Field.tsx';
import { NewReceipts, type NewReceiptsProps } from './NewReceipts.tsx';
import { Receipts } from './Receipts.tsx';
import { type SplitDone, SplitPayment } from './SplitPayment.tsx';
import { OfferWorkAdvice } from './WorkAdvice.tsx';

const COLUMN_COUNT = 8;
/** Date, property, and vendor. The tax line stands under what comes after them. */
const COLUMNS_BEFORE_NAME = 3;

interface ExpenseTableProps {
  expenses: Expense[];
  properties: PropertyChoice[];
  past: Expense[];
  today: string;
  canWrite: boolean;
  /** The one that somebody came here to see. */
  wanted?: string | null;
  /** The first row, for typing in a new expense. */
  entry?: ReactElement | false | undefined;
}

const scrollHere = (row: HTMLElement | null) => row?.scrollIntoView({ block: 'center' });

export function ExpenseTable(props: ExpenseTableProps) {
  const { expenses, properties, past, today, canWrite, wanted, entry } = props;
  const [editing, setEditing] = useState<string | null>(null);
  const nameOf = (id: string | null) =>
    id === null ? t`Shared by all` : (properties.find((property) => property.id === id)?.name ?? '');
  return (
    <table className="sheet expenses">
      <thead>
        <tr>
          <th scope="col">{t`Date`}</th>
          <th scope="col">{t`Property`}</th>
          <th scope="col">{t`Paid to`}</th>
          <th scope="col">{t`What for`}</th>
          <th scope="col">{t`Note`}</th>
          <th scope="col" className="number">{t`Amount`}</th>
          <th scope="col">{t`Receipt`}</th>
          <th>
            <span className="unseen">{t`Actions`}</span>
          </th>
        </tr>
      </thead>
      <tbody>
        {entry}
        {expenses.map((expense, i) => {
          const { id, paymentId, name, category, description, amount } = expense;
          const above = expenses[i - 1];
          const isContinued = paymentId !== null && above?.paymentId === paymentId;
          const isSamePlace = isContinued && above.propertyId === expense.propertyId;
          return editing === id ? (
            <EditRow
              key={id}
              expense={expense}
              properties={properties}
              past={past}
              onClose={() => setEditing(null)}
            />
          ) : (
            <tr
              key={id}
              ref={id === wanted ? scrollHere : undefined}
              className={`${isContinued ? 'continued' : ''} ${isSamePlace ? 'same-place' : ''} ${id === wanted ? 'wanted' : ''}`}
            >
              <td className="date">{dayName(expense.spentOn, today)}</td>
              <td className="property">{nameOf(expense.propertyId)}</td>
              <td className="vendor">{expense.vendor}</td>
              <td className="category">
                {name ?? CATEGORIES[category].label}
                <span className="on-line">{taxLineWords(category, name !== null)}</span>
                <span className="also">{description}</span>
              </td>
              <td className="description">{description}</td>
              <td className="number">
                {dollars(amount)}
                {expense.paymentTotal !== null && (
                  <span className="on-line">{tx`of ${dollars(expense.paymentTotal)}`}</span>
                )}
              </td>
              <td className="receipt">
                {!isContinued && <Receipts expense={expense} canWrite={canWrite} />}
              </td>
              <td className="row-action">
                {canWrite && (
                  <button
                    type="button"
                    className="text-button quiet"
                    onClick={() => setEditing(id)}
                    aria-label={t`Edit ${dollars(amount)}, ${expense.vendor ?? name ?? CATEGORIES[category].label}`}
                  >{t`Edit`}</button>
                )}
              </td>
            </tr>
          );
        })}
      </tbody>
    </table>
  );
}

const inCell = (name: InputName, label: string, input: ReactElement) => (
  <td key={name} className={`cell-${name}`}>
    {/* biome-ignore lint/a11y/noLabelWithoutControl: the input is passed in */}
    <label>
      <span className="cell-label">{label}</span>
      {input}
    </label>
  </td>
);

interface SaveButtonProps {
  form: string;
  isBusy: boolean;
  label: string;
  busyLabel: string;
}

/** Stands at the end of the row, or under the whole form where the row doesn't fit. */
function SaveButton({ form, isBusy, label, busyLabel }: SaveButtonProps) {
  return (
    <button type="submit" form={form} className="button" disabled={isBusy}>
      {isBusy ? busyLabel : label}
    </button>
  );
}

interface EditRowProps {
  expense: Expense;
  properties: PropertyChoice[];
  past: Expense[];
  onClose: () => void;
}

function EditRow({ expense, properties, past, onClose }: EditRowProps) {
  const { id: expenseId, clusterId, paymentTotal, vendor, amount, fileCount } = expense;
  const [draft, setDraft] = useState(() => draftOf(expense));
  const formId = useId();
  const save = useAction(async () => op('update_expense', { expenseId, ...toFields(draft) }));
  const submit = async (event: FormEvent) => {
    event.preventDefault();
    if (await save.run()) onClose();
  };
  const closeOnEscape = (event: { key: string }) => {
    if (event.key === 'Escape') onClose();
  };
  const button = <SaveButton form={formId} isBusy={save.isBusy} label={t`Save`} busyLabel={t`Saving…`} />;
  return (
    <>
      <tr className="entry" onKeyDown={closeOnEscape}>
        <ExpenseInputs
          clusterId={clusterId}
          draft={draft}
          onChange={setDraft}
          properties={properties}
          past={past}
          form={formId}
          place={inCell}
        />
        <td className="entry-actions" colSpan={COLUMN_COUNT - 6}>
          <form id={formId} onSubmit={submit} />
          {button}
        </td>
      </tr>
      <tr className="entry-more">
        <td colSpan={COLUMNS_BEFORE_NAME} className="entry-note">
          {paymentTotal !== null &&
            t`One part of ${dollars(paymentTotal)}. The date, who was paid, and the receipt belong to the whole payment.`}
        </td>
        <td colSpan={COLUMN_COUNT - COLUMNS_BEFORE_NAME}>
          <div className="entry-tools">
            <TaxLineInputs draft={draft} onChange={setDraft} form={formId} />
            <OfferWorkAdvice clusterId={clusterId} draft={draft} isRecorded onChange={setDraft} />
            <SplitPayment
              clusterId={clusterId}
              properties={properties}
              past={past}
              draft={draft}
              expense={expense}
              onDone={async () => onClose()}
            />
            <Confirm
              label={t`Delete`}
              question={paymentTotal === null ? t`Delete this expense?` : t`Delete the whole payment?`}
              yes={t`Delete it`}
              onYes={() => op('delete_expense', { expenseId })}
            >
              {tx`${dollars(paymentTotal ?? amount)}${vendor && t` to ${vendor}`} will be gone for good${paymentTotal !== null && t`, every part of it`}${fileCount > 0 && t`, with its receipts`}.`}
            </Confirm>
            <button type="button" className="text-button" onClick={onClose}>{t`Cancel`}</button>
            <span className="entry-submit">{button}</span>
            <Problem error={save.error} />
          </div>
        </td>
      </tr>
    </>
  );
}

export type Added = SplitDone;

interface NewExpenseRowProps {
  clusterId: string;
  start: Draft;
  properties: PropertyChoice[];
  past: Expense[];
  hasFocus: boolean;
  /** Narrow screens hide this row until the person asks for it. */
  isOpen: boolean;
  /** Those that go along with it. */
  receipts: NewReceiptsProps;
  /** Hears whether anything is typed in it. */
  onStart: (isStarted: boolean) => void;
  onAdd: (added: Added) => void;
}

export function NewExpenseRow(props: NewExpenseRowProps) {
  const { clusterId, start, properties, past, hasFocus, isOpen, receipts, onStart, onAdd } = props;
  const [draft, setDraft] = useState(start);
  const formId = useId();
  const vendor = useRef<HTMLInputElement>(null);
  const isFocused = useRef(false);
  const isStarted = [draft.vendor, draft.name, draft.description, draft.amount].some((typed) => typed !== '');
  useEffect(() => {
    onStart(isStarted);
    return () => onStart(false);
  }, [isStarted, onStart]);
  const startNext = (added: Added) => {
    setDraft(nextDraft({ ...draft, spentOn: added.spentOn }));
    // A dialog that closes gives the focus back to its button first.
    requestAnimationFrame(() => vendor.current?.focus());
    onAdd(added);
  };
  const add = useAction(async () => {
    const fields = toFields(draft);
    const { id } = await op('create_expense', { clusterId, ...fields });
    startNext({ id, ...fields });
  });
  const focusOnce = (row: HTMLTableRowElement | null) => {
    if (!row || !hasFocus || isFocused.current) return;
    isFocused.current = true;
    if (draft.propertyId) vendor.current?.focus();
    else row.querySelector('select')?.focus();
  };
  const button = <SaveButton form={formId} isBusy={add.isBusy} label={t`Add`} busyLabel={t`Adding…`} />;
  const waiting = isOpen ? '' : 'waiting';
  return (
    <>
      <tr className={`entry new ${waiting}`} ref={focusOnce}>
        <ExpenseInputs
          clusterId={clusterId}
          draft={draft}
          onChange={setDraft}
          properties={properties}
          past={past}
          form={formId}
          vendorRef={vendor}
          place={inCell}
        />
        <td className="entry-actions" colSpan={COLUMN_COUNT - 6}>
          <form
            id={formId}
            onSubmit={(event) => {
              event.preventDefault();
              void add.run();
            }}
          />
          {button}
        </td>
      </tr>
      <tr className={`entry-more new ${waiting}`}>
        <td colSpan={COLUMNS_BEFORE_NAME} className="entry-note">
          <NewReceipts {...receipts} />
        </td>
        <td colSpan={COLUMN_COUNT - COLUMNS_BEFORE_NAME}>
          <div className="entry-tools">
            <TaxLineInputs draft={draft} onChange={setDraft} form={formId} />
            <OfferWorkAdvice clusterId={clusterId} draft={draft} isRecorded={false} onChange={setDraft} />
            <SplitPayment
              clusterId={clusterId}
              properties={properties}
              past={past}
              draft={draft}
              onDone={async (done) => startNext(done)}
            />
            <span className="entry-submit">{button}</span>
            <Problem error={add.error} />
          </div>
        </td>
      </tr>
    </>
  );
}
