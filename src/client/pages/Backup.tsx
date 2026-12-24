import { type FormEvent, useState } from 'react';
import { Link } from 'react-router';
import { bucketIn } from '../../shared/bucket-address.ts';
import { dayName, dayOf, localDate } from '../../shared/format.ts';
import type { Backup, BackupProgress } from '../../shared/records.ts';
import { plural, say, t } from '../../shared/translate.ts';
import { ApiError, op } from '../api.ts';
import { type Action, refresh, useAction, useRead } from '../data.ts';
import { tx } from '../rich.tsx';
import { Confirm } from '../ui/Confirm.tsx';
import { SayToAi } from '../ui/CopyText.tsx';
import { Field, Problem } from '../ui/Field.tsx';
import { Section } from '../ui/Section.tsx';
import { Page } from '../ui/Shell.tsx';

const REQUEST = t`Walk me through making a private storage bucket at Cloudflare R2 or Backblaze B2, and a key that can only read and write that one bucket. I need four things at the end: the bucket’s address, its name, the access key ID, and the secret access key. Don’t ask me to show you the keys.`;

/** Goes on until everything is sent, even if the person opens another page. */
async function backUpEverything(onProgress: (filesWaiting: number) => void): Promise<void> {
  while (true) {
    const { isDone, filesWaiting, problem } = await op<BackupProgress>('run_backup');
    onProgress(filesWaiting);
    if (problem !== null) {
      await refresh();
      throw new ApiError('backup_failed', problem);
    }
    if (isDone) return;
  }
}

export function BackupPage() {
  const { data, error } = useRead('get_backup');
  const [progress, setProgress] = useState<number | null>(null);
  const run = useAction(async () => {
    setProgress(null);
    await backUpEverything(setProgress);
  });
  return (
    <Page title={t`Weekly backup`} back={{ to: '/settings', label: t`Settings` }}>
      <div className="settings">
        <Problem error={error} />
        {data?.backup === null && <SetUp onConnected={run.run} />}
        {data?.backup && (
          <Connected
            backup={data.backup}
            run={run}
            filesWaiting={(run.isBusy ? progress : null) ?? data.backup.filesWaiting}
          />
        )}
      </div>
    </Page>
  );
}

function SetUp({ onConnected }: { onConnected: () => void }) {
  return (
    <>
      <p>{t`Once a week, ypuf copies everything to a storage bucket you own: your spreadsheets and every receipt, photo, and paper. If ypuf ever goes away, you still have it all.`}</p>
      <Section title={t`1. Make a bucket`}>
        <p>{t`A bucket is a private folder at a storage company. Cloudflare and Backblaze both give you 10 GB for free. Amazon S3 works too, and so does any storage that says it’s S3 compatible.`}</p>
        <details className="more">
          <summary>{t`Show me how at Cloudflare R2`}</summary>
          <ol className="steps">
            <li>{tx`In your ${(
              <a
                href="https://dash.cloudflare.com/?to=/:account/r2/overview"
                target="_blank"
                rel="noreferrer"
              >{t`Cloudflare dashboard`}</a>
            )}, open R2 object storage, choose Create bucket, and give it a name.`}</li>
            <li>{t`Back on the R2 page, choose Manage next to API Tokens, then Create Account API token.`}</li>
            <li>{t`Choose Object Read & Write, and only the bucket you just made.`}</li>
            <li>{t`The next page shows the two keys once, and the address under them. Keep it open.`}</li>
          </ol>
        </details>
        <details className="more">
          <summary>{t`Show me how at Backblaze B2`}</summary>
          <ol className="steps">
            <li>{tx`In ${<a href="https://secure.backblaze.com/b2_buckets.htm" target="_blank" rel="noreferrer">{t`your Backblaze account`}</a>}, choose Create a Bucket, keep it private, and copy its Endpoint. That’s the address.`}</li>
            <li>{t`Under Application Keys, choose Add a New Application Key.`}</li>
            <li>{t`Pick the bucket you just made, with Read and Write access.`}</li>
            <li>{t`It shows two values once. The keyID is your access key ID, and the applicationKey is your secret access key.`}</li>
          </ol>
        </details>
        <div className="after">
          <SayToAi text={REQUEST}>{t`Or have your AI walk you through it. Say:`}</SayToAi>
        </div>
      </Section>
      <Section title={t`2. Connect it`}>
        <ConnectForm onConnected={onConnected} />
      </Section>
    </>
  );
}

interface ConnectFormProps {
  start?: { address: string; bucket: string };
  onConnected: () => void;
}

function ConnectForm({ start = { address: '', bucket: '' }, onConnected }: ConnectFormProps) {
  const [address, setAddress] = useState(start.address);
  const [bucket, setBucket] = useState(start.bucket);
  const [keyId, setKeyId] = useState('');
  const [secretKey, setSecretKey] = useState('');
  const connect = useAction(() => op('connect_backup', { address, bucket, keyId, secretKey }));
  const submit = async (event: FormEvent) => {
    event.preventDefault();
    if (await connect.run()) onConnected();
  };
  const plain = { required: true, autoCapitalize: 'none', autoCorrect: 'off', spellCheck: false };
  return (
    <form className="form" onSubmit={submit}>
      <Field label={t`Address`} hint={t`Such as https://s3.us-east-2.amazonaws.com`}>
        {(ids) => (
          <input
            {...ids}
            {...plain}
            inputMode="url"
            autoComplete="off"
            maxLength={500}
            value={address}
            onChange={(event) => setAddress(event.target.value)}
            onBlur={() => setBucket((typed) => typed || (bucketIn(address) ?? ''))}
          />
        )}
      </Field>
      <Field label={t`Bucket name`}>
        {(ids) => (
          <input
            {...ids}
            {...plain}
            autoComplete="off"
            maxLength={100}
            value={bucket}
            onChange={(event) => setBucket(event.target.value)}
          />
        )}
      </Field>
      <Field label={t`Access key ID`}>
        {(ids) => (
          <input
            {...ids}
            {...plain}
            autoComplete="off"
            maxLength={300}
            value={keyId}
            onChange={(event) => setKeyId(event.target.value)}
          />
        )}
      </Field>
      <Field
        label={t`Secret access key`}
        hint={t`ypuf encrypts it, uses it only for your backup, and never shows it again.`}
      >
        {(ids) => (
          <input
            {...ids}
            {...plain}
            type="password"
            autoComplete="off"
            maxLength={300}
            value={secretKey}
            onChange={(event) => setSecretKey(event.target.value)}
          />
        )}
      </Field>
      <Problem error={connect.error} />
      <div className="form-actions">
        <button type="submit" className="button" disabled={connect.isBusy}>
          {connect.isBusy ? t`Connecting…` : t`Connect and back up`}
        </button>
      </div>
    </form>
  );
}

function filesInBucket(all: number, waiting: number): string {
  if (all === 0) return t`None yet`;
  return t`${waiting > 0 ? t`${all - waiting} of ${all}` : all} in your bucket`;
}

function nextWords({ isRunning, nextAt }: Backup, day: (at: string) => string): string {
  if (isRunning) return t`Running now`;
  return Date.parse(nextAt) <= Date.now() ? t`Within the hour` : day(nextAt);
}

interface ConnectedProps {
  backup: Backup;
  run: Action<[]>;
  filesWaiting: number;
}

function Connected({ backup, run, filesWaiting }: ConnectedProps) {
  const [isChanging, setChanging] = useState(false);
  const today = localDate(new Date());
  const day = (at: string) => dayName(dayOf(at), today);
  const { address, bucket, folder, finishedAt } = backup;
  const problem = run.error?.message ?? (run.isBusy ? null : backup.problem && say(backup.problem));
  return (
    <>
      <p>{t`Once a week, ypuf copies whatever is new to your own storage. It never deletes anything there.`}</p>
      <dl className="facts">
        <div>
          <dt>{t`Bucket`}</dt>
          <dd>{tx`${bucket} at ${new URL(address).host}`}</dd>
        </div>
        <div>
          <dt>{t`Folder`}</dt>
          <dd>{folder}</dd>
        </div>
        <div>
          <dt>{t`Last backup`}</dt>
          <dd>{finishedAt ? day(finishedAt) : t`None yet`}</dd>
        </div>
        <div>
          <dt>{t`Next one`}</dt>
          <dd>{nextWords(backup, day)}</dd>
        </div>
        <div>
          <dt>{t`Files`}</dt>
          <dd>{filesInBucket(backup.filesSent + backup.filesWaiting, filesWaiting)}</dd>
        </div>
      </dl>
      {problem !== null && (
        <p className="problem" role="alert">
          {problem}
        </p>
      )}
      <div className="form-actions after">
        <button
          type="button"
          className={problem === null ? 'button quiet' : 'button'}
          disabled={run.isBusy}
          onClick={() => run.run()}
        >
          {run.isBusy ? t`Backing up…` : problem === null ? t`Back up now` : t`Try again`}
        </button>
        <p className="soft" role="status">
          {run.isBusy && filesWaiting > 0 && t`${plural(filesWaiting, 'file')} to go.`}
        </p>
      </div>
      <Section title={t`Getting it back`}>
        <p>{tx`Download the newest ZIP from the Records folder in your bucket, then ${<Link to="/restore">{t`restore it here`}</Link>}. ypuf gets your receipts and photos from the bucket.`}</p>
        <p className="after">{t`You don’t need ypuf for it, either. That ZIP has your spreadsheets, and Files has every receipt, photo, and paper, in a folder for each property.`}</p>
        <p className="after">{t`What you delete in ypuf stays in your bucket until you delete it there too.`}</p>
      </Section>
      <Section
        title={t`Changing it`}
        action={
          <button type="button" className="text-button" onClick={() => setChanging(!isChanging)}>
            {isChanging ? t`Never mind` : t`Use a new key or another bucket`}
          </button>
        }
      >
        {isChanging ? (
          <ConnectForm
            start={{ address, bucket }}
            onConnected={() => {
              setChanging(false);
              void run.run();
            }}
          />
        ) : (
          <Confirm
            label={t`Stop backing up`}
            question={t`Stop backing up?`}
            yes={t`Stop it`}
            onYes={() => op('disconnect_backup')}
          >{t`ypuf forgets your bucket and its key. What’s already there stays there.`}</Confirm>
        )}
      </Section>
    </>
  );
}
