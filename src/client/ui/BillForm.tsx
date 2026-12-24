import { type FormEvent, useState } from 'react';
import { EVERY_MONTHS, type EveryMonths, repeatWords } from '../../shared/bills.ts';
import { capitalize } from '../../shared/format.ts';
import type { Bill } from '../../shared/records.ts';
import { t } from '../../shared/translate.ts';
import { op } from '../api.ts';
import { isLoanLine, startBill, toBillFields, typeTitle, USUAL_BILLS, whoseBill } from '../bills.ts';
import { useAction } from '../data.ts';
import { Confirm } from './Confirm.tsx';
import { CategorySelect, type PropertyChoice, PropertySelect } from './ExpenseInputs.tsx';
import { Field, Problem } from './Field.tsx';

const ONCE = '';

interface BillFormProps {
  clusterId: string;
  /** Empty while it still has to be chosen. */
  propertyId: string;
  /** Asks which property it is for. */
  properties?: PropertyChoice[] | undefined;
  bill?: Bill;
  onClose: () => void;
}

export function BillForm({ clusterId, propertyId, properties, bill, onClose }: BillFormProps) {
  const [typed, setTyped] = useState(() => startBill(propertyId, bill));
  const change = (to: Partial<typeof typed>) => setTyped((now) => ({ ...now, ...to }));
  const save = useAction(async () => {
    const fields = toBillFields(typed);
    if (bill) await op('update_bill', { billId: bill.id, ...fields });
    else await op('create_bill', { ...whoseBill(typed.propertyId, clusterId), ...fields });
    onClose();
  });
  const submit = (event: FormEvent) => {
    event.preventDefault();
    void save.run();
  };
  return (
    <form className="inline-form" onSubmit={submit}>
      <Field label={t`What is it for?`} className="wide">
        {(ids) => (
          <>
            <input
              {...ids}
              required
              maxLength={200}
              list="usual-bills"
              autoComplete="off"
              value={typed.title}
              // biome-ignore lint/a11y/noAutofocus: the person just opened this form
              autoFocus
              onChange={(event) => setTyped(typeTitle(typed, event.target.value))}
            />
            <datalist id="usual-bills">
              {Object.keys(USUAL_BILLS).map((usual) => (
                <option key={usual} value={usual} />
              ))}
            </datalist>
          </>
        )}
      </Field>
      {properties && !bill && (
        <Field label={t`Property`}>
          {({ id }) => (
            <PropertySelect
              id={id}
              properties={properties}
              value={typed.propertyId}
              onChange={(chosen) => change({ propertyId: chosen })}
            />
          )}
        </Field>
      )}
      <Field label={t`Tax line`}>
        {({ id }) => (
          <CategorySelect id={id} value={typed.category} onChange={(category) => change({ category })} />
        )}
      </Field>
      <Field label={t`Paid to, if you like`}>
        {(ids) => (
          <input
            {...ids}
            maxLength={200}
            autoComplete="off"
            value={typed.vendor}
            onChange={(event) => change({ vendor: event.target.value })}
          />
        )}
      </Field>
      <Field label={t`Amount, if you know it`}>
        {(ids) => (
          <input
            {...ids}
            className="amount"
            inputMode="decimal"
            placeholder="0.00"
            required={typed.paysItself}
            value={typed.amount}
            onChange={(event) => change({ amount: event.target.value })}
          />
        )}
      </Field>
      <Field label={typed.everyMonths ? t`Next due` : t`Due`}>
        {(ids) => (
          <input
            {...ids}
            type="date"
            required
            value={typed.dueOn}
            onChange={(event) => change({ dueOn: event.target.value })}
          />
        )}
      </Field>
      <Field label={t`How often`}>
        {(ids) => (
          <select
            {...ids}
            value={typed.everyMonths ?? ONCE}
            onChange={({ target: { value } }) =>
              change({ everyMonths: value === ONCE ? null : (Number(value) as EveryMonths) })
            }
          >
            <option value={ONCE}>{t`Just once`}</option>
            {EVERY_MONTHS.map((months) => (
              <option key={months} value={months}>
                {capitalize(repeatWords(months))}
              </option>
            ))}
          </select>
        )}
      </Field>
      {isLoanLine(typed.category) && (
        <fieldset className="loan-fields">
          <legend>{t`Want ypuf to split every payment? These are on your loan statement.`}</legend>
          <Field label={t`Interest rate, %`}>
            {(ids) => (
              <input
                {...ids}
                inputMode="decimal"
                placeholder="6.625"
                value={typed.rate}
                onChange={(event) => change({ rate: event.target.value })}
              />
            )}
          </Field>
          <Field label={t`What you still owe`}>
            {(ids) => (
              <input
                {...ids}
                inputMode="decimal"
                placeholder="0.00"
                value={typed.balance}
                onChange={(event) => change({ balance: event.target.value })}
              />
            )}
          </Field>
          <Field label={t`Escrow in each payment, if any`}>
            {(ids) => (
              <input
                {...ids}
                inputMode="decimal"
                placeholder="0.00"
                value={typed.escrow}
                onChange={(event) => change({ escrow: event.target.value })}
              />
            )}
          </Field>
        </fieldset>
      )}
      <label className="check wide">
        <input
          type="checkbox"
          checked={typed.paysItself}
          onChange={(event) => change({ paysItself: event.target.checked })}
        />
        {t`The bank pays it by itself, so just put it in my books that day`}
      </label>
      <div className="form-actions">
        <button type="submit" className="button" disabled={save.isBusy}>
          {save.isBusy ? t`Saving…` : bill ? t`Save` : t`Add it`}
        </button>
        <button type="button" className="text-button" onClick={onClose}>{t`Cancel`}</button>
        {bill && (
          <Confirm
            label={t`Delete`}
            question={t`Delete “${bill.title}”?`}
            yes={t`Delete it`}
            onYes={() => op('delete_bill', { billId: bill.id })}
          >
            {bill.everyMonths
              ? t`It won’t come back. What you already paid stays in your books.`
              : t`ypuf will stop reminding you about it.`}
          </Confirm>
        )}
      </div>
      <Problem error={save.error} />
    </form>
  );
}
