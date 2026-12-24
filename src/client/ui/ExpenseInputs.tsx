import { type ReactElement, type RefObject, useId } from 'react';
import { CATEGORIES, CATEGORY_IDS, type CategoryId } from '../../shared/categories.ts';
import type { Expense } from '../../shared/records.ts';
import { type Draft, SHARED, typeVendor } from '../draft.ts';

export interface PropertyChoice {
  id: string;
  name: string;
}

interface ExpenseInputsProps {
  draft: Draft;
  onChange: (draft: Draft) => void;
  properties: PropertyChoice[];
  /** Newest first. Suggests vendors, and the category each one had last time. */
  past: Expense[];
  /** The form these belong to, when they sit in table cells outside it. */
  form?: string;
  vendorRef?: RefObject<HTMLInputElement | null>;
  /** Puts each input where it goes, in a table or a column. */
  place: (name: keyof Draft, label: string, input: ReactElement) => ReactElement;
}

export function ExpenseInputs(props: ExpenseInputsProps) {
  const { draft, onChange, properties, past, form, vendorRef, place } = props;
  const vendorsId = useId();
  const change = (part: Partial<Draft>) => onChange({ ...draft, ...part });
  const vendors = [...new Set(past.flatMap(({ vendor }) => vendor ?? []))];
  return (
    <>
      {place(
        'spentOn',
        'Date',
        <input
          type="date"
          form={form}
          required
          value={draft.spentOn}
          onChange={(event) => change({ spentOn: event.target.value })}
        />,
      )}
      {place(
        'propertyId',
        'Property',
        <select
          form={form}
          required
          value={draft.propertyId}
          onChange={(event) => change({ propertyId: event.target.value })}
        >
          <option value="" disabled>
            Which one?
          </option>
          {properties.map(({ id, name }) => (
            <option key={id} value={id}>
              {name}
            </option>
          ))}
          <option value={SHARED}>Shared by all</option>
        </select>,
      )}
      {place(
        'vendor',
        'Paid to',
        <>
          <input
            ref={vendorRef}
            form={form}
            maxLength={200}
            list={vendorsId}
            autoComplete="off"
            value={draft.vendor}
            onChange={(event) => onChange(typeVendor(draft, event.target.value, past))}
          />
          <datalist id={vendorsId}>
            {vendors.map((vendor) => (
              <option key={vendor} value={vendor} />
            ))}
          </datalist>
        </>,
      )}
      {place(
        'category',
        'Category',
        <CategorySelect
          form={form}
          value={draft.category}
          onChange={(category) => change({ category, isCategoryGuessed: false })}
        />,
      )}
      {place(
        'description',
        'What for',
        <input
          form={form}
          maxLength={500}
          value={draft.description}
          onChange={(event) => change({ description: event.target.value })}
        />,
      )}
      {place(
        'amount',
        'Amount',
        <input
          className="amount"
          form={form}
          required
          inputMode="decimal"
          autoComplete="off"
          placeholder="0.00"
          value={draft.amount}
          onChange={(event) => change({ amount: event.target.value })}
        />,
      )}
    </>
  );
}

interface CategorySelectProps {
  id?: string;
  form?: string | undefined;
  value: CategoryId | '';
  onChange: (category: CategoryId) => void;
}

export function CategorySelect({ id, form, value, onChange }: CategorySelectProps) {
  return (
    <select
      id={id}
      form={form}
      required
      value={value}
      onChange={(event) => onChange(event.target.value as CategoryId)}
    >
      <option value="" disabled>
        Which kind?
      </option>
      {CATEGORY_IDS.map((category) => (
        <option key={category} value={category}>
          {CATEGORIES[category].label}
        </option>
      ))}
    </select>
  );
}
