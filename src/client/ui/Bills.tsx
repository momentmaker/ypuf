import { useState } from 'react';
import { Link, useSearchParams } from 'react-router';
import { isAddedTaxBill } from '../../shared/bills.ts';
import { dayName, isLate } from '../../shared/format.ts';
import { dollars } from '../../shared/money.ts';
import { billAmount } from '../../shared/need-words.ts';
import type { Bill } from '../../shared/records.ts';
import { known, plural, t } from '../../shared/translate.ts';
import { op } from '../api.ts';
import { amountOrNull, billWords, ENTER_AMOUNT, leaveTaxToLender, splitWords } from '../bills.ts';
import { useAction, useRead } from '../data.ts';
import { tx } from '../rich.tsx';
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
  const [params, setParams] = useSearchParams();
  const asked = params.get(ENTER_AMOUNT);
  const forget = () =>
    setParams(
      (now) => {
        now.delete(ENTER_AMOUNT);
        return now;
      },
      { replace: true, preventScrollReset: true },
    );
  return (
    <Section
      id="bills"
      title={t`Bills`}
      action={
        canWrite &&
        !isAdding && (
          <button
            type="button"
            className="text-button"
            onClick={() => setAdding(true)}
          >{t`Add a bill`}</button>
        )
      }
    >
      <Problem error={error} />
      {isAdding && (
        <BillForm clusterId={clusterId} propertyId={propertyId} onClose={() => setAdding(false)} />
      )}
      {bills && (
        <BillRows
          key={asked}
          bills={bills}
          today={today}
          canWrite={canWrite}
          dueSoon={dueSoon}
          isQuiet={isAdding}
          {...(asked && { asksAmountOf: asked, onClose: forget })}
        />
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
  /** The bill whose amount somebody came here to enter. */
  asksAmountOf?: string;
  onClose?: () => void;
}

export function BillRows(props: BillRowsProps) {
  const { bills, today, canWrite, dueSoon, isQuiet, properties, asksAmountOf, onClose } = props;
  const [open, setOpen] = useState<string | null>(asksAmountOf ? `amount ${asksAmountOf}` : null);
  const [lenderPays, setLenderPays] = useState<string | null>(null);
  const leaveToLender = useAction(async ({ clusterId }: Bill, propertyId: string) => {
    await leaveTaxToLender(clusterId, propertyId);
    setLenderPays(propertyId);
  });
  const close = () => {
    setOpen(null);
    onClose?.();
  };
  const unpaid = bills.filter((bill) => bill.expenseId === null);
  const paid = bills.filter((bill) => bill.expenseId !== null).reverse();
  const placeOf = ({ propertyId }: Bill): string | null =>
    properties ? (properties.find(({ id }) => id === propertyId)?.name ?? t`Every property`) : null;
  return (
    <>
      {unpaid.length === 0 && !isQuiet && <p className="nothing">{t`Nothing to pay.`}</p>}
      {lenderPays && (
        <p className="soft" role="status">
          {tx`OK, no property tax bill here. ${<Link to={`/taxes/${lenderPays}`}>{t`Change that`}</Link>}`}
        </p>
      )}
      <Problem error={leaveToLender.error} />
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
                    <span className="name">{known(bill.title)}</span>
                    {properties && <span className="soft">{placeOf(bill)}</span>}
                    <span className={isLate(bill.dueOn, today) && !bill.paysItself ? 'late' : 'soft'}>
                      {billWords(bill, today)}
                    </span>
                  </span>
                  <span className="number">
                    {bill.amount === null ? (
                      <span className="soft">{billAmount(bill, t`Not in yet`)}</span>
                    ) : (
                      dollars(bill.amount)
                    )}
                  </span>
                  {canWrite && open !== `pay ${bill.id}` && open !== `amount ${bill.id}` && (
                    <span className="row-actions">
                      {!bill.paysItself && (
                        <button
                          type="button"
                          className={dueSoon.includes(bill.id) ? 'do' : 'text-button'}
                          onClick={() => setOpen(`${bill.amount === null ? 'amount' : 'pay'} ${bill.id}`)}
                          aria-label={`${nextStep(bill)}: ${bill.title}`}
                        >
                          {nextStep(bill)}
                        </button>
                      )}
                      {isAddedTaxBill(bill) && (
                        <button
                          type="button"
                          className="text-button"
                          disabled={leaveToLender.isBusy}
                          onClick={() => leaveToLender.run(bill, bill.propertyId ?? '')}
                        >{t`My lender pays`}</button>
                      )}
                      <button
                        type="button"
                        className="text-button quiet"
                        onClick={() => setOpen(`edit ${bill.id}`)}
                        aria-label={t`Edit ${bill.title}`}
                      >{t`Edit`}</button>
                    </span>
                  )}
                </div>
                {open === `amount ${bill.id}` && (
                  <AmountForm bill={bill} onPaid={() => setOpen(`pay ${bill.id}`)} onClose={close} />
                )}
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
                  <span className="name">{known(bill.title)}</span>
                  <span className="soft">
                    {tx`${properties && `${placeOf(bill)}, `}was due ${dayName(bill.dueOn, today)}`}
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

const nextStep = ({ amount }: Bill): string => (amount === null ? t`Enter amount` : t`Mark as paid`);

interface AmountFormProps {
  bill: Bill;
  /** It's paid already, so there is a day to enter too. */
  onPaid: () => void;
  onClose: () => void;
}

function AmountForm({ bill, onPaid, onClose }: AmountFormProps) {
  const [amount, setAmount] = useState('');
  const save = useAction(async () => {
    await op('update_bill', { billId: bill.id, amount: amountOrNull(amount) });
    onClose();
  });
  return (
    <form
      className="inline-form"
      onSubmit={(event) => {
        event.preventDefault();
        void save.run();
      }}
    >
      <Field
        label={t`Amount on the bill`}
        {...(bill.category === 'taxes' && {
          hint: t`The tax office mails it in November or December, and has it on its website.`,
        })}
      >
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
      <div className="form-actions">
        <button type="submit" className="button" disabled={save.isBusy}>
          {save.isBusy ? t`Saving…` : t`Save`}
        </button>
        <button type="button" className="text-button" onClick={onPaid}>{t`I paid it already`}</button>
        <button type="button" className="text-button" onClick={onClose}>{t`Cancel`}</button>
      </div>
      <Problem error={save.error} />
    </form>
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
      <Field label={t`Amount paid`}>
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
      <Field label={t`Paid on`}>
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
      {split && <p className="hint">{tx`That’s ${split}.`}</p>}
      <div className="form-actions">
        <button type="submit" className="button" disabled={pay.isBusy}>
          {pay.isBusy ? t`Saving…` : t`Mark as paid`}
        </button>
        <button type="button" className="text-button" onClick={onClose}>{t`Cancel`}</button>
      </div>
      <Problem error={pay.error} />
    </form>
  );
}
