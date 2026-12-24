import { type FormEvent, useState } from 'react';
import { useNavigate, useParams } from 'react-router';
import { asDone, dayName, dayOf, localDate } from '../../shared/format.ts';
import type { Cluster } from '../../shared/records.ts';
import { ROLES, type Role } from '../../shared/roles.ts';
import { useAccount } from '../account.tsx';
import { op } from '../api.ts';
import { useAction, useRead } from '../data.ts';
import { Confirm } from '../ui/Confirm.tsx';
import { Field, Problem } from '../ui/Field.tsx';
import { OWNER_KIND_NAMES } from '../ui/OwnerShares.tsx';
import { Section } from '../ui/Section.tsx';
import { Page } from '../ui/Shell.tsx';
import { NotFoundPage } from './Failed.tsx';

const ROLE_WORDS: Record<Role, string> = {
  viewer: 'Viewer: sees everything',
  manager: 'Manager: adds and edits too',
  admin: 'Admin: deletes and invites too',
};

export function ClusterPage() {
  const { clusterId } = useParams();
  const cluster = useAccount().clusters.find(({ id }) => id === clusterId);
  return cluster ? <OneCluster key={cluster.id} cluster={cluster} /> : <NotFoundPage />;
}

function OneCluster({ cluster }: { cluster: Cluster }) {
  const isAdmin = cluster.role === 'admin';
  return (
    <Page title={cluster.name} back={{ to: '/settings', label: 'Settings' }}>
      <div className="settings">
        <People cluster={cluster} isAdmin={isAdmin} />
        {isAdmin && <Rename cluster={cluster} />}
        <Owners cluster={cluster} isAdmin={isAdmin} />
        <Changes clusterId={cluster.id} />
        <Goodbye cluster={cluster} isAdmin={isAdmin} />
      </div>
    </Page>
  );
}

function People({ cluster, isAdmin }: { cluster: Cluster; isAdmin: boolean }) {
  const clusterId = cluster.id;
  const { user } = useAccount();
  const { data, error } = useRead('list_members', { clusterId });
  const change = useAction((name: string, input: Record<string, unknown>) => op(name, input));
  return (
    <Section title="People">
      <ul className="rows">
        {data?.members.map(({ userId, name, email, role }) => (
          <li key={userId} className="row">
            <span className="grow">
              <span className="name">{name || email}</span>
              {name && <span className="soft">{email}</span>}
            </span>
            {isAdmin && userId !== user.id ? (
              <span className="row-actions">
                <RoleSelect
                  label={`Role of ${name || email}`}
                  value={role}
                  onChange={(next) => change.run('change_member_role', { clusterId, userId, role: next })}
                />
                <Confirm
                  label="Remove"
                  question={`Remove ${name || email}?`}
                  yes="Remove them"
                  no="Keep them"
                  onYes={() => op('remove_member', { clusterId, userId })}
                >
                  They lose access to {cluster.name} right away.
                </Confirm>
              </span>
            ) : (
              <span className="soft">{userId === user.id ? `You, ${role}` : role}</span>
            )}
          </li>
        ))}
        {data?.invitations.map(({ id, email, role }) => (
          <li key={id} className="row">
            <span className="grow">
              <span className="name">{email}</span>
              <span className="soft">Invited as {role}. Hasn’t joined yet.</span>
            </span>
            {isAdmin && (
              <button
                type="button"
                className="text-button"
                disabled={change.isBusy}
                onClick={() => change.run('revoke_invitation', { invitationId: id })}
                aria-label={`Cancel the invitation for ${email}`}
              >
                Cancel
              </button>
            )}
          </li>
        ))}
      </ul>
      <Problem error={change.error ?? error} />
      {isAdmin && <Invite clusterId={clusterId} />}
    </Section>
  );
}

interface RoleSelectProps {
  id?: string;
  label?: string;
  value: Role;
  onChange: (role: Role) => void;
}

function RoleSelect({ id, label, value, onChange }: RoleSelectProps) {
  return (
    <select
      id={id}
      className="input"
      aria-label={label}
      value={value}
      onChange={(event) => onChange(event.target.value as Role)}
    >
      {ROLES.map((role) => (
        <option key={role} value={role}>
          {ROLE_WORDS[role]}
        </option>
      ))}
    </select>
  );
}

function Invite({ clusterId }: { clusterId: string }) {
  const [email, setEmail] = useState('');
  const [role, setRole] = useState<Role>('viewer');
  const invite = useAction(async () => {
    await op('invite_member', { clusterId, email: email.trim(), role });
    setEmail('');
  });
  const submit = (event: FormEvent) => {
    event.preventDefault();
    void invite.run();
  };
  return (
    <form className="inline-form" onSubmit={submit}>
      <Field label="Invite by email">
        {(ids) => (
          <input
            {...ids}
            type="email"
            required
            maxLength={254}
            placeholder="partner@example.com"
            value={email}
            onChange={(event) => setEmail(event.target.value)}
          />
        )}
      </Field>
      <Field label="What they can do">
        {({ id }) => <RoleSelect id={id} value={role} onChange={setRole} />}
      </Field>
      <div className="form-actions">
        <button type="submit" className="button" disabled={invite.isBusy}>
          {invite.isBusy ? 'Sending…' : 'Send it'}
        </button>
      </div>
      <Problem error={invite.error} />
    </form>
  );
}

function Rename({ cluster }: { cluster: Cluster }) {
  const [name, setName] = useState(cluster.name);
  const rename = useAction(() => op('rename_cluster', { clusterId: cluster.id, name: name.trim() }));
  const submit = (event: FormEvent) => {
    event.preventDefault();
    void rename.run();
  };
  return (
    <Section title="Name">
      <form className="one-line" onSubmit={submit}>
        <Field label="What it’s called">
          {(ids) => (
            <input
              {...ids}
              required
              maxLength={100}
              value={name}
              onChange={(event) => setName(event.target.value)}
            />
          )}
        </Field>
        {name.trim() !== cluster.name && (
          <button type="submit" className="button" disabled={rename.isBusy}>
            {rename.isBusy ? 'Saving…' : 'Save'}
          </button>
        )}
      </form>
      <Problem error={rename.error} />
    </Section>
  );
}

function Owners({ cluster, isAdmin }: { cluster: Cluster; isAdmin: boolean }) {
  const { data: owners } = useRead('list_owners', { clusterId: cluster.id });
  if (!owners?.length) return null;
  return (
    <Section title="Owners on the deeds">
      <ul className="rows">
        {owners.map(({ id, name, kind, propertyCount }) => (
          <li key={id} className="row">
            <span className="grow">
              <span className="name">{name}</span>
              <span className="soft">
                {OWNER_KIND_NAMES[kind]}, {propertyCount === 1 ? '1 property' : `${propertyCount} properties`}
              </span>
            </span>
            {isAdmin && (
              <Confirm
                label="Delete"
                question={`Delete ${name}?`}
                yes="Delete it"
                onYes={() => op('delete_owner', { ownerId: id })}
              >
                Its shares go away. The properties stay.
              </Confirm>
            )}
          </li>
        ))}
      </ul>
    </Section>
  );
}

const CHANGES_AT_FIRST = 10;
const MOST_CHANGES = 200;

function Changes({ clusterId }: { clusterId: string }) {
  const today = localDate(new Date());
  const [limit, setLimit] = useState(CHANGES_AT_FIRST);
  const { data: entries, error } = useRead('list_activity', { clusterId, limit });
  return (
    <Section title="What changed">
      <Problem error={error} />
      {entries?.length === 0 && <p className="nothing">Nothing yet.</p>}
      <ul className="rows changes">
        {entries?.map(({ id, person, agent, summary, houseRule, createdAt }) => (
          <li key={id} className="row">
            <span className="grow">{asDone(summary)}</span>
            <span className="soft">
              {agent ? `${agent}, for ${person ?? 'someone who left'}` : (person ?? 'Someone who left')}
              {houseRule && ', by your house rules'}, {dayName(dayOf(createdAt), today)}
            </span>
          </li>
        ))}
      </ul>
      {entries?.length === limit && limit < MOST_CHANGES && (
        <p className="after-table">
          <button type="button" className="text-button" onClick={() => setLimit(MOST_CHANGES)}>
            Show more
          </button>
        </p>
      )}
    </Section>
  );
}

function Goodbye({ cluster, isAdmin }: { cluster: Cluster; isAdmin: boolean }) {
  const { data } = useRead('list_members', { clusterId: cluster.id });
  const navigate = useNavigate();
  const isShared = (data?.members.length ?? 1) > 1;
  if (!isShared && !isAdmin) return null;
  const goAfter = async (operation: 'leave_cluster' | 'delete_cluster') => {
    await op(operation, { clusterId: cluster.id });
    navigate('/settings', { replace: true });
  };
  return (
    <Section title="Leaving">
      <div className="form-actions">
        {isShared && (
          <Confirm
            label="Leave this cluster"
            question={`Leave ${cluster.name}?`}
            yes="Leave"
            no="Stay"
            onYes={() => goAfter('leave_cluster')}
          >
            You won’t see its properties anymore. An admin can invite you again.
          </Confirm>
        )}
        {isAdmin && (
          <Confirm
            label="Delete this cluster"
            question={`Delete ${cluster.name}?`}
            yes="Delete it all"
            onYes={() => goAfter('delete_cluster')}
          >
            Every property, expense, and file in it goes too, for everyone it’s shared with.
          </Confirm>
        )}
      </div>
    </Section>
  );
}
