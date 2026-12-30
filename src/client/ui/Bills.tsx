import { Fragment, type ReactNode, useState } from 'react';
import { Link, useSearchParams } from 'react-router';
import { isAddedTaxBill } from '../../shared/bills.ts';
import { daysBetween } from '../../shared/dates.ts';
import { dayName, deadline, isLate } from '../../shared/format.ts';
import type { HomeProperty } from '../../shared/home.ts';
import { dollars } from '../../shared/money.ts';
import { billAmount } from '../../shared/need-words.ts';
import type { Bill } from '../../shared/records.ts';
import { known, plural, t } from '../../shared/translate.ts';
import { op } from '../api.ts';
import {
  amountOrNull,
  type BillGroup,
  billGroups,
  billWords,
  ENTER_AMOUNT,
  leaveTaxToLender,
  splitWords,
} from '../bills.ts';
import { useAction, useRead } from '../data.ts';
import { noteDone } from '../just-done.ts';
import { expensesPath } from '../links.ts';
import { costThing } from '../pictures.ts';
import { nameOf } from '../properties.ts';
import { tx } from '../rich.tsx';
import { BillForm } from './BillForm.tsx';
import { DayTile } from './DayTile.tsx';
import { Amount, DrawnRow, DrawnRows } from './DrawnRow.tsx';
import { Field, Problem } from './Field.tsx';
import { HouseMinis } from './HouseMini.tsx';
import { Icon } from './Icon.tsx';
import { RoundTool } from './RoundTool.tsx';
import { Section } from './Section.tsx';
import { Thing } from './Thing.tsx';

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
  /** Shows which home each one is for. Leave out on that home's own page. */
  homes?: HomeProperty[] | undefined;
  /** The bill whose amount somebody came here to enter. */
  asksAmountOf?: string;
  onClose?: () => void;
}

/** With a day this near, a bill has a button to say that it's paid. */
const SOON_DAYS = 31;

export function BillRows(props: BillRowsProps) {
  const { bills, today, canWrite, dueSoon, isQuiet, homes, asksAmountOf, onClose } = props;
  const [open, setOpen] = useState<string | null>(asksAmountOf ? `amount ${asksAmountOf}` : null);
  const [spread, setSpread] = useState<string[]>([]);
  const [lenderPays, setLenderPays] = useState<string | null>(null);
  const leaveToLender = useAction(async ({ clusterId }: Bill, propertyId: string) => {
    await leaveTaxToLender(clusterId, propertyId);
    setLenderPays(propertyId);
  });
  const pay = useAction(async ({ id: billId, clusterId, title }: Bill) => {
    const { expenseId } = await op<{ expenseId: string }>('pay_bill', { billId, paidOn: today });
    noteDone({
      words: t`${known(title)}: paid today.`,
      undo: () => op('delete_expense', { expenseId }),
      // The day and the amount can still be changed there.
      to: expensesPath({ cluster: clusterId, year: Number(today.slice(0, 4)), expense: expenseId }),
    });
  });
  const close = () => {
    setOpen(null);
    onClose?.();
  };
  const unpaid = billGroups(bills.filter((bill) => bill.expenseId === null));
  const paid = bills.filter((bill) => bill.expenseId !== null).reverse();
  const homesOf = (some: Bill[]): HomeProperty[] =>
    homes?.filter(({ id }) => some.some(({ propertyId }) => propertyId === id)) ?? [];
  const placeOf = ({ propertyId }: Bill): string | null => {
    if (!homes) return null;
    const home = homes.find(({ id }) => id === propertyId);
    return home ? nameOf(home) : t`Every property`;
  };

  const actions = (bill: Bill): ReactNode => {
    const { id, title, amount } = bill;
    const isSoon = dueSoon.includes(id) || daysBetween(today, bill.dueOn) <= SOON_DAYS;
    const looks = dueSoon.includes(id) ? 'do' : 'button quiet';
    return (
      <>
        {isSoon && !bill.paysItself && amount !== null && (
          <button
            type="button"
            className={looks}
            disabled={pay.isBusy}
            onClick={() => pay.run(bill)}
            aria-label={t`It’s paid: ${known(title)}`}
          >
            <Icon name="check" size={18} />
            {t`It’s paid`}
          </button>
        )}
        {isSoon && !bill.paysItself && amount === null && (
          <button
            type="button"
            className={looks}
            onClick={() => setOpen(`amount ${id}`)}
            aria-label={t`Enter amount: ${known(title)}`}
          >{t`Enter amount`}</button>
        )}
        {isAddedTaxBill(bill) && (
          <button
            type="button"
            className="text-button"
            disabled={leaveToLender.isBusy}
            onClick={() => leaveToLender.run(bill, bill.propertyId ?? '')}
          >{t`My lender pays`}</button>
        )}
        <RoundTool icon="edit" label={t`Edit ${known(title)}`} onClick={() => setOpen(`edit ${id}`)} />
      </>
    );
  };

  const about = (bill: Bill, place: string | null): ReactNode => {
    const isOverdue = isLate(bill.dueOn, today) && !bill.paysItself;
    const often = billWords(bill);
    return (
      <>
        {[place, often].filter(Boolean).join(t`, `)}
        {isOverdue && <span className="late"> {deadline(bill.dueOn, today)}</span>}
      </>
    );
  };

  const oneRow = (bill: Bill, isInGroup = false) => (
    <DrawnRow
      key={bill.id}
      picture={
        isInGroup ? <HouseMinis homes={homesOf([bill])} /> : <DayTile day={bill.dueOn} today={today} />
      }
      name={isInGroup ? placeOf(bill) : known(bill.title)}
      about={isInGroup ? billWords({ ...bill, everyMonths: null }) : about(bill, placeOf(bill))}
      beside="middle"
      middle={
        !isInGroup && (
          <>
            <Thing name={costThing(bill.category, bill.title)} size={46} />
            {homes && <HouseMinis homes={homesOf([bill])} />}
          </>
        )
      }
      side={
        <>
          <Amount>{billAmount(bill, t`Not in yet`)}</Amount>
          {canWrite && !open?.endsWith(bill.id) && actions(bill)}
        </>
      }
    >
      {open === `edit ${bill.id}` && (
        <>
          <BillForm
            clusterId={bill.clusterId}
            propertyId={bill.propertyId ?? ''}
            bill={bill}
            onClose={close}
          />
          <button
            type="button"
            className="text-button"
            onClick={() => setOpen(`pay ${bill.id}`)}
          >{t`Paid on another day, or another amount?`}</button>
        </>
      )}
      {open === `amount ${bill.id}` && (
        <AmountForm bill={bill} onPaid={() => setOpen(`pay ${bill.id}`)} onClose={close} />
      )}
      {open === `pay ${bill.id}` && <PayForm bill={bill} today={today} onClose={close} />}
    </DrawnRow>
  );

  const row = ({ bills: alike, total }: BillGroup) => {
    const [first, second] = alike;
    if (!first) return null;
    if (!second) return oneRow(first);
    const isSpread = spread.includes(first.id) || alike.some(({ id }) => open?.endsWith(id));
    return (
      <Fragment key={first.id}>
        <DrawnRow
          picture={<DayTile day={first.dueOn} today={today} />}
          name={known(first.title)}
          about={about({ ...first, loan: null }, plural(alike.length, 'home'))}
          beside="middle"
          middle={
            <>
              <Thing name={costThing(first.category, first.title)} size={46} />
              <HouseMinis homes={homesOf(alike)} />
            </>
          }
          side={
            <>
              <Amount>{total ?? t`Not in yet`}</Amount>
              <button
                type="button"
                className={alike.some(({ id }) => dueSoon.includes(id)) && !isSpread ? 'do' : 'button quiet'}
                aria-expanded={isSpread}
                onClick={() =>
                  setSpread((now) => (isSpread ? now.filter((id) => id !== first.id) : [...now, first.id]))
                }
              >
                {isSpread ? t`Show less` : t`One by one`}
              </button>
            </>
          }
        />
        {isSpread && alike.map((bill) => oneRow(bill, true))}
      </Fragment>
    );
  };

  const [byHand, byItself] = [false, true].map((isAuto) =>
    unpaid.filter(({ bills: [first] }) => first?.paysItself === isAuto),
  );
  return (
    <>
      {unpaid.length === 0 && !isQuiet && <p className="nothing">{t`Nothing to pay.`}</p>}
      {lenderPays && (
        <p className="soft" role="status">
          {tx`OK, no property tax bill here. ${<Link to={`/taxes/${lenderPays}`}>{t`Change that`}</Link>}`}
        </p>
      )}
      <Problem error={leaveToLender.error ?? pay.error} />
      {byHand && byHand.length > 0 && <DrawnRows>{byHand.map(row)}</DrawnRows>}
      {byItself && byItself.length > 0 && <DrawnRows title={t`By itself`}>{byItself.map(row)}</DrawnRows>}
      {paid.length > 0 && (
        <details className="more">
          <summary>{plural(paid.length, 'paid bill')}</summary>
          <ul className="rows">
            {paid.map((bill) => (
              <li key={bill.id} className="row">
                <span className="grow">
                  <span className="name">{known(bill.title)}</span>
                  <span className="soft">
                    {tx`${homes && `${placeOf(bill)}, `}was due ${dayName(bill.dueOn, today)}`}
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
