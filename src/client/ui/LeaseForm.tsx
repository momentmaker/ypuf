import type { FormEvent, ReactNode } from 'react';
import { ordinal } from '../../shared/dates.ts';
import { daysWords } from '../../shared/format.ts';
import type { LeaseField } from '../../shared/lease-reading.ts';
import { dollars } from '../../shared/money.ts';
import { t } from '../../shared/translate.ts';
import { useAction } from '../data.ts';
import { type Found, firstMonth, newTenant, type TypedLease, type TypedTenant } from '../lease-draft.ts';
import { DoubtMark } from './DoubtMark.tsx';
import { Field, Problem } from './Field.tsx';
import { PartMonth } from './PartMonth.tsx';

const DUE_DAYS = Array.from({ length: 28 }, (_, i) => i + 1);

interface LeaseFormProps {
  typed: TypedLease;
  onChange: (typed: TypedLease) => void;
  save: string;
  onSave: () => Promise<unknown>;
  /** Why it can't be saved yet, such as "Reading the lease…". */
  waitWords?: string | undefined;
  /** What the lease itself says about each field, once ypuf has read it. */
  found?: Partial<Record<LeaseField, Found>>;
  /** Shows that page of the lease. */
  showPage?: (page: number) => ReactNode;
  /** What comes before the tenants, such as which rental it is for. */
  children?: ReactNode;
  /** Whether the books ask for the month they move in. */
  asksForFirst: boolean;
  /** Fields that only one of the two forms has, at the end. */
  more?: ReactNode;
}

export function LeaseForm(props: LeaseFormProps) {
  const {
    typed,
    onChange,
    save,
    onSave,
    waitWords,
    found = {},
    showPage,
    asksForFirst,
    children,
    more,
  } = props;
  const first = asksForFirst ? firstMonth(typed) : null;
  const saving = useAction(onSave);
  const change = (part: Partial<TypedLease>) => onChange({ ...typed, ...part });
  const from = (field: LeaseField) => {
    const about = found[field];
    if (!about) return {};
    const { page, doubt } = about;
    return {
      className: doubt ? 'doubtful' : '',
      aside: (
        <>
          {page !== undefined && showPage?.(page)}
          <DoubtMark doubt={doubt} />
        </>
      ),
    };
  };
  const typeInto = (part: Exclude<keyof TypedLease, 'tenants'>) => ({
    value: typed[part],
    onChange: (event: { target: { value: string } }) => change({ [part]: event.target.value }),
  });
  const submit = (event: FormEvent) => {
    event.preventDefault();
    void saving.run();
  };
  return (
    <form className="form narrow" onSubmit={submit}>
      {children}
      <Tenants tenants={typed.tenants} from={from('tenants')} onChange={(tenants) => change({ tenants })} />
      <div className="form-row">
        <Field label={t`First day of the lease`} {...from('startsOn')}>
          {(ids) => <input {...ids} {...typeInto('startsOn')} type="date" required />}
        </Field>
        <Field label={t`Last day`} hint={t`Leave empty if it’s month to month.`} {...from('endsOn')}>
          {(ids) => <input {...ids} {...typeInto('endsOn')} type="date" min={typed.startsOn} />}
        </Field>
      </div>
      <div className="form-row">
        <Field label={t`Rent a month`} {...from('rent')}>
          {(ids) => (
            <input
              {...ids}
              {...typeInto('rent')}
              className="amount"
              inputMode="decimal"
              placeholder="0.00"
              required
            />
          )}
        </Field>
        <Field label={t`Deposit you hold`} {...from('deposit')}>
          {(ids) => (
            <input
              {...ids}
              {...typeInto('deposit')}
              className="amount"
              inputMode="decimal"
              placeholder="0.00"
            />
          )}
        </Field>
      </div>
      <div className="form-row">
        <Field label={t`Rent is due on the`} {...from('dueDay')}>
          {(ids) => (
            <select {...ids} {...typeInto('dueDay')}>
              {DUE_DAYS.map((day) => (
                <option key={day} value={day}>
                  {ordinal(day)}
                </option>
              ))}
            </select>
          )}
        </Field>
        <Field label={t`Days before you call it late`} {...from('graceDays')}>
          {(ids) => <input {...ids} {...typeInto('graceDays')} type="number" min={0} max={28} required />}
        </Field>
      </div>
      {first && (
        <PartMonth
          part={first}
          typed={typed.firstRent}
          onChange={(firstRent) => change({ firstRent })}
          fieldClass="half"
        >
          {t`${daysWords(first.days)} comes to ${dollars(first.amount)}, due on the first day.`}
        </PartMonth>
      )}
      {more}
      <Field label={t`Notes`}>{(ids) => <textarea {...ids} {...typeInto('notes')} maxLength={5000} />}</Field>
      <Problem error={saving.error} />
      <div className="form-actions">
        <button type="submit" className="button" disabled={saving.isBusy || waitWords !== undefined}>
          {saving.isBusy ? t`Saving…` : (waitWords ?? save)}
        </button>
      </div>
    </form>
  );
}

interface TenantsProps {
  tenants: TypedTenant[];
  from: { className?: string; aside?: ReactNode };
  onChange: (tenants: TypedTenant[]) => void;
}

function Tenants({ tenants, from, onChange }: TenantsProps) {
  const change = (key: string, part: Partial<TypedTenant>) =>
    onChange(tenants.map((tenant) => (tenant.key === key ? { ...tenant, ...part } : tenant)));
  return (
    <fieldset className="tenants">
      <legend className="unseen">{t`Tenants`}</legend>
      {tenants.map((tenant, i) => (
        <div key={tenant.key} className="form-row">
          <Field label={i === 0 ? t`Tenant` : t`And`} {...(i === 0 ? from : {})}>
            {(ids) => (
              <input
                {...ids}
                required
                maxLength={120}
                autoComplete="off"
                placeholder={t`First and last name`}
                value={tenant.name}
                onChange={(event) => change(tenant.key, { name: event.target.value })}
              />
            )}
          </Field>
          <Field label={t`Email`}>
            {(ids) => (
              <input
                {...ids}
                type="email"
                maxLength={254}
                autoComplete="off"
                value={tenant.email}
                onChange={(event) => change(tenant.key, { email: event.target.value })}
              />
            )}
          </Field>
          <Field label={t`Phone`}>
            {(ids) => (
              <input
                {...ids}
                type="tel"
                maxLength={40}
                autoComplete="off"
                value={tenant.phone}
                onChange={(event) => change(tenant.key, { phone: event.target.value })}
              />
            )}
          </Field>
          {tenants.length > 1 && (
            <button
              type="button"
              className="text-button quiet"
              aria-label={t`Remove ${tenant.name || t`this tenant`}`}
              onClick={() => onChange(tenants.filter(({ key }) => key !== tenant.key))}
            >{t`Remove`}</button>
          )}
        </div>
      ))}
      {tenants.length < 12 && (
        <button
          type="button"
          className="text-button"
          onClick={() => onChange([...tenants, newTenant()])}
        >{t`Add another tenant`}</button>
      )}
    </fieldset>
  );
}
