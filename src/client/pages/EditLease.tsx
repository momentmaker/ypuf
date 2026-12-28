import { useState } from 'react';
import { useNavigate, useParams } from 'react-router';
import { localDate } from '../../shared/format.ts';
import type { LeaseDetail } from '../../shared/records.ts';
import { t } from '../../shared/translate.ts';
import { useRole } from '../account.tsx';
import { op } from '../api.ts';
import { useRead } from '../data.ts';
import { asksForFirstMonth, firstRentField, leaseFields, typedLease } from '../lease-draft.ts';
import { namesOf } from '../rent.ts';
import { tx } from '../rich.tsx';
import { Confirm } from '../ui/Confirm.tsx';
import { Field } from '../ui/Field.tsx';
import { LeaseForm } from '../ui/LeaseForm.tsx';
import { Section } from '../ui/Section.tsx';
import { Page } from '../ui/Shell.tsx';
import { Failed } from './Failed.tsx';

export function EditLeasePage() {
  const { leaseId = '' } = useParams();
  const { data: lease, error, reload } = useRead('get_lease', { leaseId, today: localDate(new Date()) });
  if (lease) return <EditLease key={leaseId} lease={lease} />;
  return error ? <Failed error={error} onRetry={reload} /> : <Page title={t`Lease`}>{null}</Page>;
}

function EditLease({ lease }: { lease: LeaseDetail }) {
  const { id: leaseId, tenants, place, clusterId } = lease;
  const { canWrite, isAdmin } = useRole(clusterId);
  const navigate = useNavigate();
  const [typed, setTyped] = useState(() => typedLease(lease));
  const asksForFirst = asksForFirstMonth(lease, typed, localDate(new Date()));
  const here = { to: `/leases/${leaseId}`, label: namesOf(tenants) };
  if (!canWrite) {
    return (
      <Page title={namesOf(tenants)} back={here}>
        <p>{t`You can see this lease, but not change it.`}</p>
      </Page>
    );
  }
  return (
    <Page title={t`Edit the lease`} subtitle={place} back={here}>
      <LeaseForm
        typed={typed}
        onChange={setTyped}
        save={t`Save`}
        asksForFirst={asksForFirst}
        onSave={async () => {
          await op('update_lease', {
            leaseId,
            ...leaseFields(typed),
            ...(asksForFirst && firstRentField(typed)),
            rekeyedOn: typed.rekeyedOn || null,
          });
          navigate(here.to);
        }}
        more={
          <Field label={t`Locks changed on`}>
            {(ids) => (
              <input
                {...ids}
                type="date"
                value={typed.rekeyedOn}
                onChange={(event) => setTyped({ ...typed, rekeyedOn: event.target.value })}
              />
            )}
          </Field>
        }
      />
      {isAdmin && (
        <Section title={t`Delete it`}>
          <p>{t`Did they move out? Record that on the lease instead, and everything stays in your records.`}</p>
          <Confirm
            label={t`Delete this lease`}
            question={t`Delete this lease?`}
            yes={t`Delete it all`}
            onYes={async () => {
              await op('delete_lease', { leaseId });
              navigate('/rent', { replace: true });
            }}
          >{tx`The payments, messages, and notes of ${namesOf(tenants)} go with it, for good.`}</Confirm>
        </Section>
      )}
    </Page>
  );
}
