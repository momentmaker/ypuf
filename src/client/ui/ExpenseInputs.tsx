import { type ReactElement, type RefObject, useId } from 'react';
import { CATEGORIES, CATEGORY_IDS, type CategoryId } from '../../shared/categories.ts';
import { ASSET_KINDS, type AssetKind } from '../../shared/depreciation.ts';
import type { Expense, ExpenseName } from '../../shared/records.ts';
import { t } from '../../shared/translate.ts';
import { useRead } from '../data.ts';
import { type Draft, SHARED, typeDraftName, typeVendor } from '../draft.ts';
import { Field } from './Field.tsx';

export interface PropertyChoice {
  id: string;
  name: string;
}

export type InputName = 'spentOn' | 'propertyId' | 'vendor' | 'name' | 'description' | 'amount';

interface ExpenseInputsProps {
  clusterId: string;
  draft: Draft;
  onChange: (draft: Draft) => void;
  properties: PropertyChoice[];
  /** Newest first. Suggests vendors, and the name and tax line each one had last time. */
  past: Expense[];
  /** The form these belong to, when they sit in table cells outside it. */
  form?: string;
  vendorRef?: RefObject<HTMLInputElement | null>;
  /** Puts each input where it goes, in a table or a column. */
  place: (name: InputName, label: string, input: ReactElement) => ReactElement;
}

export function ExpenseInputs(props: ExpenseInputsProps) {
  const { clusterId, draft, onChange, properties, past, form, vendorRef, place } = props;
  const { data: names = [] } = useRead('list_expense_names', { clusterId });
  const vendorsId = useId();
  const change = (part: Partial<Draft>) => onChange({ ...draft, ...part });
  const vendors = [...new Set(past.flatMap(({ vendor }) => vendor ?? []))];
  return (
    <>
      {place(
        'spentOn',
        t`Date`,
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
        t`Property`,
        <PropertySelect
          form={form}
          properties={properties}
          value={draft.propertyId}
          onChange={(propertyId) => change({ propertyId })}
        />,
      )}
      {place(
        'vendor',
        t`Paid to`,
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
        'name',
        t`What for`,
        <NameInput
          form={form}
          names={names}
          value={draft.name}
          onChange={(name) => onChange(typeDraftName(draft, name, names, past))}
        />,
      )}
      {place(
        'description',
        t`Note`,
        <input
          form={form}
          maxLength={500}
          value={draft.description}
          onChange={(event) => change({ description: event.target.value })}
        />,
      )}
      {place(
        'amount',
        t`Amount`,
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

interface NameInputProps {
  id?: string;
  className?: string;
  /** Only where nothing else on the page says what it is. */
  label?: string;
  form?: string | undefined;
  names: ExpenseName[];
  value: string;
  onChange: (name: string) => void;
}

/** The owner's own word for a cost, with the ones they used before. */
export function NameInput({ id, className, label, form, names, value, onChange }: NameInputProps) {
  const listId = useId();
  return (
    <>
      <input
        id={id}
        className={className}
        aria-label={label}
        form={form}
        maxLength={80}
        list={listId}
        autoComplete="off"
        placeholder={t`In your words`}
        value={value}
        onChange={(event) => onChange(event.target.value)}
      />
      <datalist id={listId}>
        {names.map(({ name, category }) => (
          <option key={name} value={name}>
            {lineLabel(category)}
          </option>
        ))}
      </datalist>
    </>
  );
}

interface PropertySelectProps {
  id?: string;
  form?: string | undefined;
  properties: PropertyChoice[];
  value: string;
  onChange: (propertyId: string) => void;
}

export function PropertySelect({ id, form, properties, value, onChange }: PropertySelectProps) {
  return (
    <select id={id} form={form} required value={value} onChange={(event) => onChange(event.target.value)}>
      <option value="" disabled>{t`Which one?`}</option>
      {properties.map((property) => (
        <option key={property.id} value={property.id}>
          {property.name}
        </option>
      ))}
      <option value={SHARED}>{t`Shared by all`}</option>
    </select>
  );
}

/** Starts with the words, so typing the first letters in a list finds it. */
export function lineLabel(category: CategoryId): string {
  const { label, scheduleELine } = CATEGORIES[category];
  return scheduleELine === null ? label : t`${label}, line ${scheduleELine}`;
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
      <option value="" disabled>{t`Which tax line?`}</option>
      {CATEGORY_IDS.map((category) => (
        <option key={category} value={category}>
          {lineLabel(category)}
        </option>
      ))}
    </select>
  );
}

const ASSET_WORDS: Record<AssetKind, string> = {
  building: t`Part of the building`,
  five_year: t`Appliance, carpet, or furniture`,
  fifteen_year: t`Fence, driveway, or shrubs`,
};

interface TaxLineInputsProps {
  draft: Draft;
  onChange: (draft: Draft) => void;
  form?: string;
}

/** Where a cost goes on the tax form, and what an improvement needs for its depreciation. */
export function TaxLineInputs({ draft, onChange, form }: TaxLineInputsProps) {
  const change = (part: Partial<Draft>) => onChange({ ...draft, ...part });
  return (
    <>
      <Field label={t`Tax line`} className="tax-line">
        {({ id }) => (
          <CategorySelect
            id={id}
            form={form}
            value={draft.category}
            onChange={(category) => change({ category, isCategoryGuessed: false })}
          />
        )}
      </Field>
      {draft.category === 'improvement' && (
        <>
          <Field label={t`What it is`} className="tax-line">
            {(ids) => (
              <select
                {...ids}
                form={form}
                value={draft.depreciatesAs}
                onChange={(event) => change({ depreciatesAs: event.target.value as AssetKind })}
              >
                {ASSET_KINDS.map((kind) => (
                  <option key={kind} value={kind}>
                    {ASSET_WORDS[kind]}
                  </option>
                ))}
              </select>
            )}
          </Field>
          <Field label={t`Ready to use on`} className="tax-line">
            {(ids) => (
              <input
                {...ids}
                type="date"
                form={form}
                value={draft.inServiceOn || draft.spentOn}
                onChange={(event) =>
                  change({ inServiceOn: event.target.value === draft.spentOn ? '' : event.target.value })
                }
              />
            )}
          </Field>
        </>
      )}
    </>
  );
}
