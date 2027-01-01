import { type FormEvent, useState } from 'react';
import { Link, useNavigate } from 'react-router';
import { dayName, dayOf, fileSize, localDate } from '../../shared/format.ts';
import type { Backup } from '../../shared/records.ts';
import { isEnglish, LANGUAGE_IDS, LANGUAGES, type Language, say, t } from '../../shared/translate.ts';
import { useAccount, useWritableClusters } from '../account.tsx';
import { auth, op } from '../api.ts';
import { forgetEverything, useAction, useRead } from '../data.ts';
import { languageNow, switchLanguage } from '../language.ts';
import { forgetMe } from '../me.ts';
import { forgetNotifications } from '../notifications.ts';
import { forgetAnswers } from '../paper-answers.ts';
import { addIcon, useDevice } from '../phone.ts';
import { tx } from '../rich.tsx';
import { useSite } from '../site.tsx';
import { type Theme, useSky } from '../street/SkyProvider.tsx';
import { AddByHand } from '../ui/AddByHand.tsx';
import { AiLogin } from '../ui/AiLogin.tsx';
import { Confirm } from '../ui/Confirm.tsx';
import { AgentAddress, SayToAi } from '../ui/CopyText.tsx';
import { EmailedReceipts } from '../ui/EmailedReceipts.tsx';
import { Field, Problem } from '../ui/Field.tsx';
import { NotifySwitch } from '../ui/NotifySwitch.tsx';
import { PolicyLinks } from '../ui/PolicyLinks.tsx';
import { ReadingChoice } from '../ui/ReceiptReading.tsx';
import { Section } from '../ui/Section.tsx';
import { Page } from '../ui/Shell.tsx';
import '../ui/switch.css';

export function SettingsPage() {
  const clusters = useWritableClusters();
  const isDemo = useSite()?.isDemo ?? false;
  return (
    <Page title={t`Settings`}>
      <div className="settings">
        <You isDemo={isDemo} />
        <LanguageChoice />
        <YourAi />
        <Clusters />
        <ReadingChoice />
        {clusters.map(({ id, name }) => (
          <EmailedReceipts
            key={id}
            clusterId={id}
            title={clusters.length > 1 ? t`Receipts by email for ${name}` : t`Receipts by email`}
          />
        ))}
        <LightChoice />
        <OnYourPhone />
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
    await forgetNotifications().catch(console.error);
    forgetMe();
    forgetAnswers();
    navigate('/sign-in', { replace: true });
    forgetEverything();
  });
  const submit = (event: FormEvent) => {
    event.preventDefault();
    void rename.run();
  };
  return (
    <Section title={t`You`}>
      <form className="one-line" onSubmit={submit}>
        <Field
          label={t`Your name`}
          hint={t`Tenants see it under what you write to them, and so do people you share with.`}
        >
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
            {rename.isBusy ? t`Saving…` : t`Save`}
          </button>
        )}
      </form>
      <Problem error={rename.error ?? leave.error} />
      {isDemo ? (
        <p className="after">{t`You’re trying the demo. This account is gone a day after you opened it.`}</p>
      ) : (
        <p className="after">
          {tx`Signed in as ${user.email}.`}{' '}
          <button
            type="button"
            className="text-button"
            disabled={leave.isBusy}
            onClick={() => leave.run()}
          >{t`Sign out`}</button>
        </p>
      )}
    </Section>
  );
}

function YourAi() {
  const { data: agents, error } = useRead('list_agents');
  const today = localDate(new Date());
  return (
    <Section title={t`Your AI`}>
      <p>{tx`Bring Claude, ChatGPT, Muse, or any AI that takes connectors. Add this address there, and it can do what you can. It asks you before it books a repair, writes to a tenant, deletes anything, or lets anyone in. ${<Link to="/by-itself">{t`Your house rules`}</Link>} say what it can go ahead with.`}</p>
      <AgentAddress />
      <AiLogin />
      {agents && agents.length > 0 ? (
        <ul className="rows">
          {agents.map(({ id, name, canWrite, connectedAt, isExpected }) => (
            <li key={id} className="row">
              <span className="grow">
                <span className="name">{name ?? t`An app with no name`}</span>
                <span className="soft">
                  {canWrite ? t`Sees and changes things` : t`Only sees things`},{' '}
                  {isExpected ? t`and hasn’t signed in yet` : t`since ${dayName(dayOf(connectedAt), today)}`}
                </span>
              </span>
              <Confirm
                label={t`Disconnect`}
                question={t`Disconnect ${name ?? t`this app`}?`}
                yes={t`Disconnect it`}
                onYes={() => op('disconnect_agent', { agentId: id })}
              >{t`It loses access right away. You can connect it again whenever you like.`}</Confirm>
            </li>
          ))}
        </ul>
      ) : (
        <SayToAi text={t`What needs me at my rentals this month?`}>{t`Once it’s in, try asking it:`}</SayToAi>
      )}
      <p className="after">
        <Link to="/bring-in">{t`Bring in old records with it`}</Link>
      </p>
      <p>
        <Link to="/ai-changes">{t`See what it did, and undo it`}</Link>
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
      title={t`Sharing`}
      action={
        !isAdding && (
          <button
            type="button"
            className="text-button"
            onClick={() => setAdding(true)}
          >{t`Make another cluster`}</button>
        )
      }
    >
      <p>{t`A cluster is a group of properties you share as one. Open it to invite a partner, a handyman, or an accountant.`}</p>
      <ul className="rows">
        {clusters.map(({ id, name: clusterName, role }) => (
          <li key={id} className="row">
            <Link to={`/clusters/${id}`} className="grow name">
              {clusterName}
            </Link>
            <span className="soft">{tx`You’re ${isEnglish() ? `${role === 'admin' ? 'an' : 'a'} ${role}` : say(role)}`}</span>
          </li>
        ))}
      </ul>
      {isAdding && (
        <form className="one-line" onSubmit={submit}>
          <Field label={t`Name of the new cluster`}>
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
            {add.isBusy ? t`Making…` : t`Make it`}
          </button>
        </form>
      )}
      <Problem error={add.error} />
    </Section>
  );
}

const LIGHTS: { theme: Theme; label: string }[] = [
  { theme: 'sun', label: t`Follow the sun at my houses` },
  { theme: 'day', label: t`Always light` },
  { theme: 'night', label: t`Always dark` },
];

function LanguageChoice() {
  const now = languageNow();
  const choose = useAction(async (language: Language) => {
    await op('set_language', { language });
    switchLanguage(language);
  });
  return (
    <Section title={t`Language`}>
      <fieldset className="options">
        <legend className="unseen">{t`Language`}</legend>
        {LANGUAGE_IDS.map((language) => (
          <label key={language} lang={language}>
            <input
              type="radio"
              name="language"
              checked={now === language}
              disabled={choose.isBusy}
              onChange={() => choose.run(language)}
            />
            {LANGUAGES[language]}
          </label>
        ))}
      </fieldset>
      <p className="soft after">{t`Emails to you come in this language, too. What goes to a tenant, the county, or your tax preparer stays in English.`}</p>
      <Problem error={choose.error} />
    </Section>
  );
}

function LightChoice() {
  const { theme, setTheme } = useSky();
  return (
    <Section title={t`Light`}>
      <fieldset className="options">
        <legend className="unseen">{t`Light`}</legend>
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
      <p className="soft after">{t`The street on the home screen always shows the real sky.`}</p>
    </Section>
  );
}

/** What makes ypuf an app. Each phone and computer has its own. */
function OnYourPhone() {
  const { isInstalled, isPhone } = useDevice();
  const canWrite = useWritableClusters().length > 0;
  return (
    <Section title={isPhone ? t`On your phone` : t`On your devices`}>
      {canWrite && (
        <ul className="switches">
          <NotifySwitch />
        </ul>
      )}
      {!isInstalled && (
        <>
          <p className="after">{t`Put ypuf on your home screen, and it opens like an app. You can take receipts with no signal, too. They go up once you’re back.`}</p>
          {isPhone ? <AddHere /> : <AddOnAPhone />}
        </>
      )}
    </Section>
  );
}

function AddHere() {
  const { howToAdd } = useDevice();
  if (howToAdd === 'by hand') return <AddByHand />;
  if (howToAdd === null) return <AddOnAPhone />;
  return (
    <p className="after">
      <button type="button" className="button" onClick={() => void addIcon()}>{t`Add it`}</button>
    </p>
  );
}

function AddOnAPhone() {
  return (
    <dl className="facts">
      <div>
        <dt>{t`iPhone`}</dt>
        <dd>{t`Open ypuf in Safari. Tap Share, then Add to Home Screen.`}</dd>
      </div>
      <div>
        <dt>{t`Android`}</dt>
        <dd>{t`Open ypuf in Chrome. Tap the three dots, then Add to home screen.`}</dd>
      </div>
    </dl>
  );
}

function YourData() {
  const { propertiesUsed, propertyLimit, storageUsedBytes, storageLimitBytes, contactEmail } = useAccount();
  const { data, error } = useRead('get_backup');
  return (
    <Section title={t`Your records`}>
      <p>{t`They’re yours. Download everything in one ZIP: spreadsheets that open in Excel, a complete data file, and every receipt, photo, and paper.`}</p>
      <p className="after">
        <a className="button quiet" href="/api/export" download>{t`Download everything`}</a>{' '}
        <Link to="/restore">{t`Restore a backup`}</Link>
      </p>
      <dl className="facts">
        {data && (
          <div>
            <dt>{t`Weekly backup`}</dt>
            <dd>
              {backupWords(data.backup)} <Link to="/backup">{data.backup ? t`See it` : t`Set it up`}</Link>
            </dd>
          </div>
        )}
        <div>
          <dt>{t`Properties`}</dt>
          <dd>{propertyLimit === null ? propertiesUsed : t`${propertiesUsed} of ${propertyLimit}`}</dd>
        </div>
        <div>
          <dt>{t`Files`}</dt>
          <dd>
            {storageUsedBytes === 0 ? '0 MB' : fileSize(storageUsedBytes)}
            {storageLimitBytes !== null && t` of ${fileSize(storageLimitBytes)}`}
          </dd>
        </div>
      </dl>
      {contactEmail && (
        <p>{tx`Need room for more? Write to ${<a href={`mailto:${contactEmail}?subject=More%20properties`}>{contactEmail}</a>}.`}</p>
      )}
      <Problem error={error} />
    </Section>
  );
}

function backupWords(backup: Backup | null): string {
  if (!backup) return t`Off.`;
  if (backup.isRunning) return t`To ${backup.bucket}. It’s running now.`;
  if (backup.problem) return t`To ${backup.bucket}. It needs a look.`;
  if (!backup.finishedAt) return t`To ${backup.bucket}. The first one isn’t finished.`;
  return t`To ${backup.bucket}. Last one ${dayName(dayOf(backup.finishedAt), localDate(new Date()))}.`;
}

function DeleteAccount() {
  const navigate = useNavigate();
  return (
    <Section title={t`Leaving`}>
      <p>{t`Download everything first. Deleting is instant, and there’s no undo.`}</p>
      <Confirm
        label={t`Delete my account`}
        question={t`Delete your account?`}
        yes={t`Delete everything`}
        no={t`Stay`}
        onYes={async () => {
          await op('delete_account');
          await forgetNotifications().catch(console.error);
          forgetMe();
          forgetAnswers();
          navigate('/sign-in', { replace: true });
          forgetEverything();
        }}
      >{t`Every property, expense, and file that only you use will be gone for good.`}</Confirm>
    </Section>
  );
}
