import { type FormEvent, useState } from 'react';
import { Link, useNavigate } from 'react-router';
import { dayName, dayOf, fileSize, localDate } from '../../shared/format.ts';
import type { Backup } from '../../shared/records.ts';
import { useAccount, useWritableClusters } from '../account.tsx';
import { auth, op } from '../api.ts';
import { forgetEverything, useAction, useRead } from '../data.ts';
import { useSite } from '../site.tsx';
import { type Theme, useSky } from '../street/SkyProvider.tsx';
import { AiLogin } from '../ui/AiLogin.tsx';
import { Confirm } from '../ui/Confirm.tsx';
import { AgentAddress, SayToAi } from '../ui/CopyText.tsx';
import { EmailedReceipts } from '../ui/EmailedReceipts.tsx';
import { Field, Problem } from '../ui/Field.tsx';
import { PolicyLinks } from '../ui/PolicyLinks.tsx';
import { Section } from '../ui/Section.tsx';
import { Page } from '../ui/Shell.tsx';

export function SettingsPage() {
  const clusters = useWritableClusters();
  const isDemo = useSite()?.isDemo ?? false;
  return (
    <Page title="Settings">
      <div className="settings">
        <You isDemo={isDemo} />
        <YourAi />
        <Clusters />
        {clusters.map(({ id, name }) => (
          <EmailedReceipts
            key={id}
            clusterId={id}
            title={clusters.length > 1 ? `Receipts by email for ${name}` : 'Receipts by email'}
          />
        ))}
        <LightChoice />
        <YourData />
        {!isDemo && <DeleteAccount />}
        <PolicyLinks className="after-list" />
      </div>
    </Page>
  );
}

function You({ isDemo }: { isDemo: boolean }) {
  const { user } = useAccount();
  const navigate = useNavigate();
  const [name, setName] = useState(user.name);
  const rename = useAction(() => auth.rename(name.trim()));
  const leave = useAction(async () => {
    await auth.signOut();
    navigate('/sign-in', { replace: true });
    forgetEverything();
  });
  const submit = (event: FormEvent) => {
    event.preventDefault();
    void rename.run();
  };
  return (
    <Section title="You">
      <form className="one-line" onSubmit={submit}>
        <Field label="Your name" hint="People you share with see it.">
          {(ids) => (
            <input
              {...ids}
              required
              maxLength={100}
              autoComplete="name"
              value={name}
              onChange={(event) => setName(event.target.value)}
            />
          )}
        </Field>
        {name.trim() !== user.name && (
          <button type="submit" className="button" disabled={rename.isBusy}>
            {rename.isBusy ? 'Saving…' : 'Save'}
          </button>
        )}
      </form>
      <Problem error={rename.error ?? leave.error} />
      {isDemo ? (
        <p className="after">You’re trying the demo. This account is gone a day after you opened it.</p>
      ) : (
        <p className="after">
          Signed in as {user.email}.{' '}
          <button type="button" className="text-button" disabled={leave.isBusy} onClick={() => leave.run()}>
            Sign out
          </button>
        </p>
      )}
    </Section>
  );
}

function YourAi() {
  const { data: agents, error } = useRead('list_agents');
  const today = localDate(new Date());
  return (
    <Section title="Your AI">
      <p>
        Bring Claude, ChatGPT, Muse, or any AI that takes connectors. Add this address there, and it can do
        what you can. It asks you before it books a repair, writes to a tenant, deletes anything, or lets
        anyone in. <Link to="/rules">Your house rules</Link> say what it can go ahead with.
      </p>
      <AgentAddress />
      <AiLogin />
      {agents && agents.length > 0 ? (
        <ul className="rows">
          {agents.map(({ id, name, canWrite, connectedAt, isExpected }) => (
            <li key={id} className="row">
              <span className="grow">
                <span className="name">{name ?? 'An app with no name'}</span>
                <span className="soft">
                  {canWrite ? 'Sees and changes things' : 'Only sees things'},{' '}
                  {isExpected ? 'and hasn’t signed in yet' : `since ${dayName(dayOf(connectedAt), today)}`}
                </span>
              </span>
              <Confirm
                label="Disconnect"
                question={`Disconnect ${name ?? 'this app'}?`}
                yes="Disconnect it"
                onYes={() => op('disconnect_agent', { agentId: id })}
              >
                It loses access right away. You can connect it again whenever you like.
              </Confirm>
            </li>
          ))}
        </ul>
      ) : (
        <SayToAi text="What needs me at my rentals this month?">Once it’s in, try asking it:</SayToAi>
      )}
      <p className="after">
        <Link to="/bring-in">Bring in old records with it</Link>
      </p>
      <Problem error={error} />
    </Section>
  );
}

function Clusters() {
  const { clusters } = useAccount();
  const navigate = useNavigate();
  const [name, setName] = useState('');
  const [isAdding, setAdding] = useState(false);
  const add = useAction(async () => {
    const { id } = await op('create_cluster', { name });
    navigate(`/clusters/${id}`);
  });
  const submit = (event: FormEvent) => {
    event.preventDefault();
    void add.run();
  };
  return (
    <Section
      title="Sharing"
      action={
        !isAdding && (
          <button type="button" className="text-button" onClick={() => setAdding(true)}>
            Make another cluster
          </button>
        )
      }
    >
      <p>
        A cluster is a group of properties you share as one. Open it to invite a partner, a handyman, or an
        accountant.
      </p>
      <ul className="rows">
        {clusters.map(({ id, name: clusterName, role }) => (
          <li key={id} className="row">
            <Link to={`/clusters/${id}`} className="grow name">
              {clusterName}
            </Link>
            <span className="soft">You’re {role === 'admin' ? 'an admin' : `a ${role}`}</span>
          </li>
        ))}
      </ul>
      {isAdding && (
        <form className="one-line" onSubmit={submit}>
          <Field label="Name of the new cluster">
            {(ids) => (
              <input
                {...ids}
                required
                maxLength={100}
                value={name}
                // biome-ignore lint/a11y/noAutofocus: the person just opened this form
                autoFocus
                onChange={(event) => setName(event.target.value)}
              />
            )}
          </Field>
          <button type="submit" className="button" disabled={add.isBusy}>
            {add.isBusy ? 'Making…' : 'Make it'}
          </button>
        </form>
      )}
      <Problem error={add.error} />
    </Section>
  );
}

const LIGHTS: { theme: Theme; label: string }[] = [
  { theme: 'sun', label: 'Follow the sun at my houses' },
  { theme: 'day', label: 'Always light' },
  { theme: 'night', label: 'Always dark' },
];

function LightChoice() {
  const { theme, setTheme } = useSky();
  return (
    <Section title="Light">
      <fieldset className="options">
        <legend className="unseen">Light</legend>
        {LIGHTS.map((choice) => (
          <label key={choice.theme}>
            <input
              type="radio"
              name="light"
              checked={theme === choice.theme}
              onChange={() => setTheme(choice.theme)}
            />
            {choice.label}
          </label>
        ))}
      </fieldset>
      <p className="soft after">The street on the home screen always shows the real sky.</p>
    </Section>
  );
}

function YourData() {
  const { propertiesUsed, propertyLimit, storageUsedBytes, storageLimitBytes, contactEmail } = useAccount();
  const { data, error } = useRead('get_backup');
  return (
    <Section title="Your records">
      <p>
        They’re yours. Download everything in one ZIP: spreadsheets that open in Excel, a complete data file,
        and every receipt, photo, and paper.
      </p>
      <p className="after">
        <a className="button quiet" href="/api/export" download>
          Download everything
        </a>
      </p>
      <dl className="facts">
        {data && (
          <div>
            <dt>Weekly backup</dt>
            <dd>
              {backupWords(data.backup)} <Link to="/backup">{data.backup ? 'See it' : 'Set it up'}</Link>
            </dd>
          </div>
        )}
        <div>
          <dt>Properties</dt>
          <dd>{propertyLimit === null ? propertiesUsed : `${propertiesUsed} of ${propertyLimit}`}</dd>
        </div>
        <div>
          <dt>Files</dt>
          <dd>
            {storageUsedBytes === 0 ? '0 MB' : fileSize(storageUsedBytes)}
            {storageLimitBytes !== null && ` of ${fileSize(storageLimitBytes)}`}
          </dd>
        </div>
      </dl>
      {contactEmail && (
        <p>
          Need room for more? Write to{' '}
          <a href={`mailto:${contactEmail}?subject=More%20properties`}>{contactEmail}</a>.
        </p>
      )}
      <Problem error={error} />
    </Section>
  );
}

function backupWords(backup: Backup | null): string {
  if (!backup) return 'Off.';
  if (backup.isRunning) return `To ${backup.bucket}. It’s running now.`;
  if (backup.problem) return `To ${backup.bucket}. It needs a look.`;
  if (!backup.finishedAt) return `To ${backup.bucket}. The first one isn’t finished.`;
  return `To ${backup.bucket}. Last one ${dayName(dayOf(backup.finishedAt), localDate(new Date()))}.`;
}

function DeleteAccount() {
  const navigate = useNavigate();
  return (
    <Section title="Leaving">
      <p>Download everything first. Deleting is instant, and there’s no undo.</p>
      <Confirm
        label="Delete my account"
        question="Delete your account?"
        yes="Delete everything"
        no="Stay"
        onYes={async () => {
          await op('delete_account');
          navigate('/sign-in', { replace: true });
          forgetEverything();
        }}
      >
        Every property, expense, and file that only you use will be gone for good.
      </Confirm>
    </Section>
  );
}
