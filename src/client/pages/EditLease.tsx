import { useNavigate, useParams } from 'react-router';
import { localDate } from '../../shared/format.ts';
import type { LeaseDetail } from '../../shared/records.ts';
import { useRole } from '../account.tsx';
import { op } from '../api.ts';
import { useRead } from '../data.ts';
import { namesOf } from '../rent.ts';
import { Confirm } from '../ui/Confirm.tsx';
import { Field } from '../ui/Field.tsx';
import { LeaseForm, leaseFields, typedLease } from '../ui/LeaseForm.tsx';
import { Section } from '../ui/Section.tsx';
import { Page } from '../ui/Shell.tsx';
import { Failed } from './Failed.tsx';

export function EditLeasePage() {
  const { leaseId = '' } = useParams();
  const { data: lease, error, reload } = useRead('get_lease', { leaseId, today: localDate(new Date()) });
  if (lease) return <EditLease key={leaseId} lease={lease} />;
  return error ? <Failed error={error} onRetry={reload} /> : <Page title="Lease">{null}</Page>;
}

function EditLease({ lease }: { lease: LeaseDetail }) {
  const { id: leaseId, tenants, place, clusterId } = lease;
  const { canWrite, isAdmin } = useRole(clusterId);
  const navigate = useNavigate();
  const here = { to: `/leases/${leaseId}`, label: namesOf(tenants) };
  if (!canWrite) {
    return (
      <Page title={namesOf(tenants)} back={here}>
        <p>You can see this lease, but not change it.</p>
      </Page>
    );
  }
  return (
    <Page title="Edit the lease" subtitle={place} back={here}>
      <LeaseForm
        start={typedLease(lease)}
        save="Save"
        onSave={async (typed) => {
          await op('update_lease', { leaseId, ...leaseFields(typed), rekeyedOn: typed.rekeyedOn || null });
          navigate(here.to);
        }}
        more={({ rekeyedOn }, change) => (
          <Field label="Locks changed on">
            {(ids) => (
              <input
                {...ids}
                type="date"
                value={rekeyedOn}
                onChange={(event) => change({ rekeyedOn: event.target.value })}
              />
            )}
          </Field>
        )}
      />
      {isAdmin && (
        <Section title="Delete it">
          <p>Did they move out? Record that on the lease instead, and everything stays in your records.</p>
          <Confirm
            label="Delete this lease"
            question="Delete this lease?"
            yes="Delete it all"
            onYes={async () => {
              await op('delete_lease', { leaseId });
              navigate('/rent', { replace: true });
            }}
          >
            The payments, messages, and notes of {namesOf(tenants)} go with it, for good.
          </Confirm>
        </Section>
      )}
    </Page>
  );
}
