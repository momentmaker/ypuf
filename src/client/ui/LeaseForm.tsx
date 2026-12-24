import { type FormEvent, type ReactNode, useState } from 'react';
import { ordinal } from '../../shared/dates.ts';
import type { Lease, Tenant } from '../../shared/records.ts';
import { t } from '../../shared/translate.ts';
import { useAction } from '../data.ts';
import { typedPrice } from '../rent.ts';
import { Field, Problem } from './Field.tsx';

interface TypedTenant {
  key: string;
  name: string;
  email: string;
  phone: string;
}

/** A lease as it is being typed. Empty text means not filled in. */
export interface TypedLease {
  tenants: TypedTenant[];
  startsOn: string;
  endsOn: string;
  rent: string;
  dueDay: string;
  graceDays: string;
  deposit: string;
  rekeyedOn: string;
  notes: string;
}

const newTenant = (): TypedTenant => ({ key: crypto.randomUUID(), name: '', email: '', phone: '' });

export const emptyLease = (): TypedLease => ({
  tenants: [newTenant()],
  startsOn: '',
  endsOn: '',
  rent: '',
  dueDay: '1',
  graceDays: '3',
  deposit: '',
  rekeyedOn: '',
  notes: '',
});

export const typedLease = (lease: Lease): TypedLease => ({
  tenants: lease.tenants.map(({ name, email, phone }) => ({
    ...newTenant(),
    name,
    email: email ?? '',
    phone: phone ?? '',
  })),
  startsOn: lease.startsOn,
  endsOn: lease.endsOn ?? '',
  rent: lease.rent,
  dueDay: String(lease.dueDay),
  graceDays: String(lease.graceDays),
  deposit: lease.deposit === '0.00' ? '' : lease.deposit,
  rekeyedOn: lease.rekeyedOn ?? '',
  notes: lease.notes ?? '',
});

const textOrNull = (typed: string) => typed.trim() || null;

export function leaseFields(typed: TypedLease) {
  return {
    tenants: typed.tenants.map(
      ({ name, email, phone }): Tenant => ({ name, email: textOrNull(email), phone: textOrNull(phone) }),
    ),
    startsOn: typed.startsOn,
    endsOn: textOrNull(typed.endsOn),
    rent: typedPrice(typed.rent, 'rent'),
    dueDay: Number(typed.dueDay),
    graceDays: Number(typed.graceDays),
    deposit: typed.deposit.trim() === '' ? '0.00' : typedPrice(typed.deposit, 'deposit'),
    notes: textOrNull(typed.notes),
  };
}

const DUE_DAYS = Array.from({ length: 28 }, (_, i) => i + 1);

interface LeaseFormProps {
  start: TypedLease;
  save: string;
  onSave: (typed: TypedLease) => Promise<unknown>;
  /** What comes before the tenants, such as which rental it is for. */
  children?: ReactNode;
  /** Fields that only one of the two forms has, at the end. */
  more?: (typed: TypedLease, change: (part: Partial<TypedLease>) => void) => ReactNode;
}

export function LeaseForm({ start, save, onSave, children, more }: LeaseFormProps) {
  const [typed, setTyped] = useState(start);
  const saving = useAction(() => onSave(typed));
  const change = (part: Partial<TypedLease>) => setTyped((all) => ({ ...all, ...part }));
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
      <Tenants tenants={typed.tenants} onChange={(tenants) => change({ tenants })} />
      <div className="form-row">
        <Field label={t`First day of the lease`}>
          {(ids) => <input {...ids} {...typeInto('startsOn')} type="date" required />}
        </Field>
        <Field label={t`Last day`} hint={t`Leave empty if it’s month to month.`}>
          {(ids) => <input {...ids} {...typeInto('endsOn')} type="date" min={typed.startsOn} />}
        </Field>
      </div>
      <div className="form-row">
        <Field label={t`Rent a month`}>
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
        <Field label={t`Deposit you hold`}>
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
        <Field label={t`Rent is due on the`}>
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
        <Field label={t`Days before you call it late`}>
          {(ids) => <input {...ids} {...typeInto('graceDays')} type="number" min={0} max={28} required />}
        </Field>
      </div>
      {more?.(typed, change)}
      <Field label={t`Notes`}>{(ids) => <textarea {...ids} {...typeInto('notes')} maxLength={5000} />}</Field>
      <Problem error={saving.error} />
      <div className="form-actions">
        <button type="submit" className="button" disabled={saving.isBusy}>
          {saving.isBusy ? t`Saving…` : save}
        </button>
      </div>
    </form>
  );
}

function Tenants({
  tenants,
  onChange,
}: {
  tenants: TypedTenant[];
  onChange: (tenants: TypedTenant[]) => void;
}) {
  const change = (key: string, part: Partial<TypedTenant>) =>
    onChange(tenants.map((tenant) => (tenant.key === key ? { ...tenant, ...part } : tenant)));
  return (
    <fieldset className="tenants">
      <legend className="unseen">{t`Tenants`}</legend>
      {tenants.map((tenant, i) => (
        <div key={tenant.key} className="form-row">
          <Field label={i === 0 ? t`Tenant` : t`And`}>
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
