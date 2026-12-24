import { type FormEvent, useState } from 'react';
import { bucketIn } from '../../shared/bucket-address.ts';
import { dayName, dayOf, localDate, plural } from '../../shared/format.ts';
import type { Backup, BackupProgress } from '../../shared/records.ts';
import { ApiError, op } from '../api.ts';
import { type Action, refresh, useAction, useRead } from '../data.ts';
import { Confirm } from '../ui/Confirm.tsx';
import { SayToAi } from '../ui/CopyText.tsx';
import { Field, Problem } from '../ui/Field.tsx';
import { Section } from '../ui/Section.tsx';
import { Page } from '../ui/Shell.tsx';

const REQUEST =
  'Walk me through making a private storage bucket at Cloudflare R2 or Backblaze B2, and a key that can only read and write that one bucket. I need four things at the end: the bucket’s address, its name, the access key ID, and the secret access key. Don’t ask me to show you the keys.';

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
    <Page title="Weekly backup" back={{ to: '/settings', label: 'Settings' }}>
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
      <p>
        Once a week, ypuf copies everything to a storage bucket you own: your spreadsheets and every receipt,
        photo, and paper. If ypuf ever goes away, you still have it all.
      </p>
      <Section title="1. Make a bucket">
        <p>
          A bucket is a private folder at a storage company. Cloudflare and Backblaze both give you 10 GB for
          free. Amazon S3 works too, and so does any storage that says it’s S3 compatible.
        </p>
        <details className="more">
          <summary>Show me how at Cloudflare R2</summary>
          <ol className="steps">
            <li>
              In your{' '}
              <a
                href="https://dash.cloudflare.com/?to=/:account/r2/overview"
                target="_blank"
                rel="noreferrer"
              >
                Cloudflare dashboard
              </a>
              , open R2 object storage, choose Create bucket, and give it a name.
            </li>
            <li>Back on the R2 page, choose Manage next to API Tokens, then Create Account API token.</li>
            <li>Choose Object Read &amp; Write, and only the bucket you just made.</li>
            <li>The next page shows the two keys once, and the address under them. Keep it open.</li>
          </ol>
        </details>
        <details className="more">
          <summary>Show me how at Backblaze B2</summary>
          <ol className="steps">
            <li>
              In{' '}
              <a href="https://secure.backblaze.com/b2_buckets.htm" target="_blank" rel="noreferrer">
                your Backblaze account
              </a>
              , choose Create a Bucket, keep it private, and copy its Endpoint. That’s the address.
            </li>
            <li>Under Application Keys, choose Add a New Application Key.</li>
            <li>Pick the bucket you just made, with Read and Write access.</li>
            <li>
              It shows two values once. The keyID is your access key ID, and the applicationKey is your secret
              access key.
            </li>
          </ol>
        </details>
        <div className="after">
          <SayToAi text={REQUEST}>Or have your AI walk you through it. Say:</SayToAi>
        </div>
      </Section>
      <Section title="2. Connect it">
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
      <Field label="Address" hint="Such as https://s3.us-east-2.amazonaws.com">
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
      <Field label="Bucket name">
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
      <Field label="Access key ID">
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
        label="Secret access key"
        hint="ypuf encrypts it, uses it only for your backup, and never shows it again."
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
          {connect.isBusy ? 'Connecting…' : 'Connect and back up'}
        </button>
      </div>
    </form>
  );
}

function filesInBucket(all: number, waiting: number): string {
  if (all === 0) return 'None yet';
  return `${waiting > 0 ? `${all - waiting} of ${all}` : all} in your bucket`;
}

function nextWords({ isRunning, nextAt }: Backup, day: (at: string) => string): string {
  if (isRunning) return 'Running now';
  return Date.parse(nextAt) <= Date.now() ? 'Within the hour' : day(nextAt);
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
  const problem = run.error?.message ?? (run.isBusy ? null : backup.problem);
  return (
    <>
      <p>Once a week, ypuf copies whatever is new to your own storage. It never deletes anything there.</p>
      <dl className="facts">
        <div>
          <dt>Bucket</dt>
          <dd>
            {bucket} at {new URL(address).host}
          </dd>
        </div>
        <div>
          <dt>Folder</dt>
          <dd>{folder}</dd>
        </div>
        <div>
          <dt>Last backup</dt>
          <dd>{finishedAt ? day(finishedAt) : 'None yet'}</dd>
        </div>
        <div>
          <dt>Next one</dt>
          <dd>{nextWords(backup, day)}</dd>
        </div>
        <div>
          <dt>Files</dt>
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
          {run.isBusy ? 'Backing up…' : problem === null ? 'Back up now' : 'Try again'}
        </button>
        <p className="soft" role="status">
          {run.isBusy && filesWaiting > 0 && `${plural(filesWaiting, 'file')} to go.`}
        </p>
      </div>
      <Section title="Getting it back">
        <p>
          Open your bucket and download the folder. The newest ZIP in Records has your spreadsheets and the
          complete data file. Files has every receipt, photo, and paper, in a folder for each property.
        </p>
        <p className="after">What you delete in ypuf stays in your bucket until you delete it there too.</p>
      </Section>
      <Section
        title="Changing it"
        action={
          <button type="button" className="text-button" onClick={() => setChanging(!isChanging)}>
            {isChanging ? 'Never mind' : 'Use a new key or another bucket'}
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
            label="Stop backing up"
            question="Stop backing up?"
            yes="Stop it"
            onYes={() => op('disconnect_backup')}
          >
            ypuf forgets your bucket and its key. What’s already there stays there.
          </Confirm>
        )}
      </Section>
    </>
  );
}
