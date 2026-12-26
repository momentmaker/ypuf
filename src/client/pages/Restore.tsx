import { useEffect, useState } from 'react';
import { Link } from 'react-router';
import { longDate } from '../../shared/dates.ts';
import { dayOf, listOf } from '../../shared/format.ts';
import type { BackupLook, FilesToCome } from '../../shared/records.ts';
import { plural, say, t } from '../../shared/translate.ts';
import { op } from '../api.ts';
import { type BackupCluster, type OpenBackup, openBackup } from '../backup-file.ts';
import { bringFiles } from '../bring-files.ts';
import { type Action, useAction, useRead } from '../data.ts';
import { tx } from '../rich.tsx';
import { Confirm } from '../ui/Confirm.tsx';
import { Problem } from '../ui/Field.tsx';
import { FilePicker } from '../ui/FilePicker.tsx';
import { Section } from '../ui/Section.tsx';
import { Page } from '../ui/Shell.tsx';

export function RestorePage() {
  const { data: coming, error } = useRead('list_files_to_come');
  const [backup, setBackup] = useState<OpenBackup | null>(null);
  const [progress, setProgress] = useState<Progress>({ left: 0, missing: 0, isOver: false });
  const open = useAction(async (files: File[]) => {
    setBackup(null);
    setProgress({ left: 0, missing: 0, isOver: false });
    setBackup(
      await openBackup(files.map((file) => ({ path: file.webkitRelativePath || file.name, blob: file }))),
    );
  });
  const bring = useAction(async () => {
    const missing = await bringFiles(backup, (left) => setProgress({ left, missing: 0, isOver: false }));
    setProgress({ left: 0, missing, isOver: true });
  });
  const files = coming && (coming.files.length > 0 || bring.isBusy || progress.isOver) && (
    <ComingFiles coming={coming} hasBackup={backup !== null} bring={bring} progress={progress} />
  );
  return (
    <Page title={t`Restore a backup`} back={{ to: '/settings', label: t`Settings` }}>
      <div className="settings">
        <p>{t`Choose a backup, and ypuf puts back the rentals that are missing, with everything that belongs to them. What you have now stays just as it is.`}</p>
        <div className="form-actions after">
          <FilePicker
            className={backup || (coming && canFetchSome(coming)) ? 'button quiet' : 'button'}
            accept=".zip"
            onPick={open.run}
          >
            {backup ? t`Choose another ZIP` : t`Choose the ZIP`}
          </FilePicker>
          <FilePicker className="text-button" isFolder onPick={open.run}>{t`Or a folder`}</FilePicker>
        </div>
        <Problem error={open.error ?? error} />
        {backup ? (
          <>
            <p className="after-list">{t`This backup is from ${longDate(dayOf(backup.madeAt))}.`}</p>
            {backup.clusters.map((cluster) => (
              <ClusterInIt key={cluster.id} backup={backup} cluster={cluster} onBack={bring.run} />
            ))}
            {files}
          </>
        ) : (
          <>
            {files}
            <WhereItIs />
          </>
        )}
      </div>
    </Page>
  );
}

const canFetchSome = ({ files, hasBucket }: FilesToCome) =>
  hasBucket && files.some((file) => file.isInBucket);

function WhereItIs() {
  return (
    <Section title={t`Where to find it`}>
      <p>{t`If you used Download everything, it’s in your downloads, and its name starts with ypuf-export. A Mac may have unpacked it already. Then choose the folder.`}</p>
      <p className="after">{t`If ypuf backs up to your bucket each week, download the newest ZIP from its Records folder. Your receipts and photos can stay in the bucket. ypuf gets them from there.`}</p>
      <p className="after">{t`To take a rental back to how it was that day, delete it in ypuf first.`}</p>
    </Section>
  );
}

interface Progress {
  left: number;
  /** How many the last try didn't find. */
  missing: number;
  isOver: boolean;
}

interface ComingFilesProps {
  coming: FilesToCome;
  hasBackup: boolean;
  bring: Action<[]>;
  progress: Progress;
}

/** The records are back by now. Their files come one at a time, and can come later. */
function ComingFiles({ coming, hasBackup, bring, progress }: ComingFilesProps) {
  const { files, hasBucket } = coming;
  const isInBucket = files.some((file) => file.isInBucket);
  const canFetch = canFetchSome(coming);
  const count = plural(files.length, 'file');
  if (bring.isBusy || files.length === 0) {
    return (
      <Section title={t`Your files`}>
        <p role="status">
          {bring.isBusy
            ? t`Bringing them back. ${plural(progress.left, 'file')} to go.`
            : t`They’re all back.`}
        </p>
      </Section>
    );
  }
  const needsBucket = isInBucket && !hasBucket;
  const canTry = canFetch || (hasBackup && !(needsBucket && progress.missing > 0));
  return (
    <Section title={t`Your files`}>
      {needsBucket ? (
        <p>{tx`${count} still to come. They’re in the bucket of your weekly backup. ${<Link to="/backup">{t`Connect it`}</Link>}, then come back here.`}</p>
      ) : progress.missing > 0 ? (
        <p>{t`${count} didn’t come along, because this backup doesn’t have them.`}</p>
      ) : (
        <p>
          {t`${count} still to come.`}{' '}
          {!canTry && t`Choose the same backup again, and ypuf goes on with them.`}
        </p>
      )}
      <Problem error={bring.error} />
      <div className="form-actions after">
        {canTry && (
          <button
            type="button"
            className={progress.missing > 0 ? 'button quiet' : 'button'}
            onClick={() => bring.run()}
          >
            {progress.isOver || bring.error ? t`Try again` : t`Bring them back`}
          </button>
        )}
        <Confirm
          label={t`Go on without them`}
          question={t`Go on without ${count}?`}
          yes={t`Go on without them`}
          no={t`Keep waiting`}
          isQuiet
          onYes={() => op('forget_files_to_come')}
        >{t`Everything else stays. Your backup still has the files, but ypuf won’t ask for them again.`}</Confirm>
      </div>
    </Section>
  );
}

interface ClusterInItProps {
  backup: OpenBackup;
  cluster: BackupCluster;
  onBack: () => void;
}

function ClusterInIt({ backup, cluster, onBack }: ClusterInItProps) {
  const { accountId, folder } = backup;
  const [look, setLook] = useState<BackupLook | null>(null);
  const [isBack, setBack] = useState(false);
  const check = useAction(async () => setLook(await op('look_at_backup', { accountId, folder, cluster })));
  const restore = useAction(async () => {
    await op('restore_backup', { accountId, folder, cluster });
    setBack(true);
  });
  useEffect(() => {
    void check.run();
  }, []);
  const putBack = async () => {
    if (await restore.run()) onBack();
  };
  return (
    <Section title={cluster.name}>
      <Problem error={check.error} />
      {check.isBusy && <p role="status">{t`Looking through it…`}</p>}
      {isBack && <p role="status">{tx`It’s back. ${<Link to="/properties">{t`See your rentals`}</Link>}`}</p>}
      {look && !isBack && (
        <WhatComesBack look={look} wasShared={(cluster.memberships?.length ?? 0) > 1}>
          <Problem error={restore.error} />
          <div className="form-actions after">
            <button type="button" className="button" disabled={restore.isBusy} onClick={putBack}>
              {restore.isBusy ? t`Putting it back…` : t`Put it back`}
            </button>
          </div>
        </WhatComesBack>
      )}
    </Section>
  );
}

function belongings({ leases, expenses, repairs, files }: BackupLook): string[] {
  return [
    ...(leases > 0 ? [plural(leases, 'lease')] : []),
    ...(expenses > 0 ? [plural(expenses, 'expense')] : []),
    ...(repairs > 0 ? [plural(repairs, 'repair')] : []),
    ...(files > 0 ? [plural(files, 'file')] : []),
  ];
}

interface WhatComesBackProps {
  look: BackupLook;
  wasShared: boolean;
  /** The button, when there is something to put back and room for it. */
  children: React.ReactNode;
}

function WhatComesBack({ look, wasShared, children }: WhatComesBackProps) {
  const { state, rentals, stickersToPrint, stopsMessages, problem } = look;
  const gone = rentals.filter(({ isHere }) => !isHere);
  const here = rentals.filter(({ isHere }) => isHere);
  if (state === 'not_yours') {
    return <p>{t`Someone else runs this cluster now. They can put it back.`}</p>;
  }
  if (state === 'here' && gone.length === 0) {
    return <p>{t`Nothing is missing. Every rental in this backup is still in ypuf.`}</p>;
  }
  const along = belongings(look);
  return (
    <>
      {gone.length > 0 && (
        <ul className="rows">
          {gone.map(({ id, street, city, nickname }) => (
            <li key={id} className="row">
              <span className="grow">
                <span className="name">{nickname ?? street}</span>
                <span className="soft">{nickname ? `${street}, ${city}` : city}</span>
              </span>
            </li>
          ))}
        </ul>
      )}
      {along.length > 0 && <p className="after">{t`Along with ${listOf(along)}.`}</p>}
      {here.length > 0 && (
        <p className="after">{t`Still in ypuf, so nothing changes there: ${listOf(here.map(({ nickname, street }) => nickname ?? street))}.`}</p>
      )}
      {stopsMessages && (
        <p className="after">{t`Automatic messages to tenants turn off, because ypuf can’t know what happened since that day. Bring rent and repairs up to date first, then turn them on again in your house rules.`}</p>
      )}
      {stickersToPrint > 0 && (
        <p className="after">{t`The stickers and the signs in the yard get new codes, so print them again.`}</p>
      )}
      {state === 'gone' && wasShared && (
        <p className="after">{t`Only you will see it. Invite the people you shared it with again.`}</p>
      )}
      {problem ? (
        <p className="problem" role="alert">
          {say(problem)}
        </p>
      ) : (
        children
      )}
    </>
  );
}
