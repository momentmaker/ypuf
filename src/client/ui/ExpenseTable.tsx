import { type FormEvent, type ReactElement, useId, useRef, useState } from 'react';
import { CATEGORIES } from '../../shared/categories.ts';
import { dollars } from '../../shared/money.ts';
import type { Expense } from '../../shared/records.ts';
import { op } from '../api.ts';
import { useAction } from '../data.ts';
import { type Draft, draftOf, nextDraft, toFields } from '../draft.ts';
import { dayName } from '../format.ts';
import { Confirm } from './Confirm.tsx';
import { ExpenseInputs, type PropertyChoice } from './ExpenseInputs.tsx';
import { Problem } from './Field.tsx';
import { Receipts } from './Receipts.tsx';

const COLUMN_COUNT = 8;

interface ExpenseTableProps {
  expenses: Expense[];
  properties: PropertyChoice[];
  past: Expense[];
  today: string;
  canWrite: boolean;
  /** The first row, for typing in a new expense. */
  entry?: ReactElement | false | undefined;
}

export function ExpenseTable({ expenses, properties, past, today, canWrite, entry }: ExpenseTableProps) {
  const [editing, setEditing] = useState<string | null>(null);
  const nameOf = (id: string | null) =>
    id === null ? 'Shared by all' : (properties.find((property) => property.id === id)?.name ?? '');
  return (
    <table className="sheet expenses">
      <thead>
        <tr>
          <th scope="col">Date</th>
          <th scope="col">Property</th>
          <th scope="col">Paid to</th>
          <th scope="col">Category</th>
          <th scope="col">What for</th>
          <th scope="col" className="number">
            Amount
          </th>
          <th scope="col">Receipt</th>
          <th>
            <span className="unseen">Actions</span>
          </th>
        </tr>
      </thead>
      <tbody>
        {entry}
        {expenses.map((expense) =>
          editing === expense.id ? (
            <EditRow
              key={expense.id}
              expense={expense}
              properties={properties}
              past={past}
              onClose={() => setEditing(null)}
            />
          ) : (
            <tr key={expense.id}>
              <td className="date">{dayName(expense.spentOn, today)}</td>
              <td className="property">{nameOf(expense.propertyId)}</td>
              <td className="vendor">{expense.vendor}</td>
              <td className="category">
                {CATEGORIES[expense.category].label}
                <span className="also">{expense.description}</span>
              </td>
              <td className="description">{expense.description}</td>
              <td className="number">{dollars(expense.amount)}</td>
              <td className="receipt">
                <Receipts expense={expense} canWrite={canWrite} />
              </td>
              <td className="row-action">
                {canWrite && (
                  <button
                    type="button"
                    className="text-button quiet"
                    onClick={() => setEditing(expense.id)}
                    aria-label={`Edit ${dollars(expense.amount)}, ${expense.vendor ?? CATEGORIES[expense.category].label}`}
                  >
                    Edit
                  </button>
                )}
              </td>
            </tr>
          ),
        )}
      </tbody>
    </table>
  );
}

const inCell = (name: keyof Draft, label: string, input: ReactElement) => (
  <td key={name} className={`cell-${name}`}>
    {/* biome-ignore lint/a11y/noLabelWithoutControl: the input is passed in */}
    <label>
      <span className="cell-label">{label}</span>
      {input}
    </label>
  </td>
);

interface EditRowProps {
  expense: Expense;
  properties: PropertyChoice[];
  past: Expense[];
  onClose: () => void;
}

function EditRow({ expense, properties, past, onClose }: EditRowProps) {
  const [draft, setDraft] = useState(() => draftOf(expense));
  const formId = useId();
  const save = useAction(async () => op('update_expense', { expenseId: expense.id, ...toFields(draft) }));
  const submit = async (event: FormEvent) => {
    event.preventDefault();
    if (await save.run()) onClose();
  };
  const closeOnEscape = (event: { key: string }) => {
    if (event.key === 'Escape') onClose();
  };
  return (
    <>
      <tr className="entry" onKeyDown={closeOnEscape}>
        <ExpenseInputs
          draft={draft}
          onChange={setDraft}
          properties={properties}
          past={past}
          form={formId}
          place={inCell}
        />
        <td className="entry-actions" colSpan={COLUMN_COUNT - 6}>
          <form id={formId} onSubmit={submit}>
            <button type="submit" className="button" disabled={save.isBusy}>
              {save.isBusy ? 'Saving…' : 'Save'}
            </button>
          </form>
        </td>
      </tr>
      <tr className="entry-more">
        <td colSpan={COLUMN_COUNT}>
          <div>
            <Problem error={save.error} />
            <button type="button" className="text-button" onClick={onClose}>
              Cancel
            </button>
            <Confirm
              label="Delete"
              question="Delete this expense?"
              yes="Delete it"
              onYes={() => op('delete_expense', { expenseId: expense.id })}
            >
              {dollars(expense.amount)}
              {expense.vendor && ` to ${expense.vendor}`} will be gone for good
              {expense.fileCount > 0 && ', with its receipts'}.
            </Confirm>
          </div>
        </td>
      </tr>
    </>
  );
}

export interface Added {
  id: string;
  spentOn: string;
  propertyId: string | null;
  amount: string;
  vendor: string | null;
}

interface NewExpenseRowProps {
  clusterId: string;
  start: Draft;
  properties: PropertyChoice[];
  past: Expense[];
  hasFocus: boolean;
  /** Narrow screens hide this row until the person asks for it. */
  isOpen: boolean;
  onAdd: (added: Added) => void;
}

export function NewExpenseRow(props: NewExpenseRowProps) {
  const { clusterId, start, properties, past, hasFocus, isOpen, onAdd } = props;
  const [draft, setDraft] = useState(start);
  const formId = useId();
  const vendor = useRef<HTMLInputElement>(null);
  const isFocused = useRef(false);
  const add = useAction(async () => {
    const fields = toFields(draft);
    const { id } = await op('create_expense', { clusterId, ...fields });
    setDraft(nextDraft(draft));
    vendor.current?.focus();
    onAdd({ id, ...fields });
  });
  const focusOnce = (row: HTMLTableRowElement | null) => {
    if (!row || !hasFocus || isFocused.current) return;
    isFocused.current = true;
    if (draft.propertyId) vendor.current?.focus();
    else row.querySelector('select')?.focus();
  };
  return (
    <>
      <tr className={`entry new ${isOpen ? '' : 'waiting'}`} ref={focusOnce}>
        <ExpenseInputs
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
          >
            <button type="submit" className="button" disabled={add.isBusy}>
              {add.isBusy ? 'Adding…' : 'Add'}
            </button>
          </form>
        </td>
      </tr>
      {add.error && (
        <tr className="entry-more new">
          <td colSpan={COLUMN_COUNT}>
            <Problem error={add.error} />
          </td>
        </tr>
      )}
    </>
  );
}
