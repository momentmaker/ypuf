import { type FormEvent, Fragment, type ReactElement, useRef, useState } from 'react';
import { Link } from 'react-router';
import { CATEGORIES } from '../../shared/categories.ts';
import { dayName, deadline, isLate, localDate, recordWords } from '../../shared/format.ts';
import type { HomeProperty } from '../../shared/home.ts';
import { dollars } from '../../shared/money.ts';
import type { ReceiptReading } from '../../shared/receipt-reading.ts';
import type { Cluster, Expense, ListedFile } from '../../shared/records.ts';
import { plural, say, t } from '../../shared/translate.ts';
import { useAccount, useWritableClusters } from '../account.tsx';
import { ApiError, op } from '../api.ts';
import { useAction, useRead } from '../data.ts';
import { type Draft, emptyDraft, findFiled, findTwin, nextDraft, toFields } from '../draft.ts';
import { onlyId, useHomes, usePropertyNames } from '../properties.ts';
import { type Doubt, type Doubts, doubtsAbout, fillIn } from '../receipt-draft.ts';
import { tx } from '../rich.tsx';
import { MailboxOnStrip } from '../street/scenes.tsx';
import { isMailEmpty } from '../street/words.ts';
import { AddReceipt } from '../ui/AddReceipt.tsx';
import { DeleteFile } from '../ui/DeleteFile.tsx';
import { DoubtMark } from '../ui/DoubtMark.tsx';
import { EmailedReceipts } from '../ui/EmailedReceipts.tsx';
import { ExpenseInputs, type InputName, type PropertyChoice, TaxLineInputs } from '../ui/ExpenseInputs.tsx';
import { Problem } from '../ui/Field.tsx';
import { FileThumb, fileUrl } from '../ui/FileThumb.tsx';
import { MAILBOX } from '../ui/Gliding.tsx';
import { LitWindow } from '../ui/Icon.tsx';
import { OfferReading, type Reader, ReadingNote, useReceiptReader } from '../ui/ReceiptReading.tsx';
import { Section } from '../ui/Section.tsx';
import { Page } from '../ui/Shell.tsx';
import { SplitPayment } from '../ui/SplitPayment.tsx';
import { useWaitingReceipts, WaitingReceipts } from '../ui/WaitingReceipts.tsx';
import { OfferWorkAdvice } from '../ui/WorkAdvice.tsx';

const MOST_ROWS = 500;

export function MailboxPage() {
  const today = localDate(new Date());
  const { data: home, error } = useRead('get_home', { today });
  const clusters = useWritableClusters();
  const accept = useAction((invitationId: string) => op('accept_invitation', { invitationId }));
  const mailbox = home?.mailbox;
  const { id: userId } = useAccount().user;
  const waiting = useWaitingReceipts(userId);
  const isEmpty = mailbox !== undefined && isMailEmpty(mailbox) && waiting.length === 0;
  return (
    <Page
      title={t`Mailbox`}
      back={{ to: '/', label: t`Home`, state: { home: MAILBOX } }}
      scene={<MailboxOnStrip isEmpty={isEmpty} />}
    >
      <Problem error={error} />
      {clusters.length > 0 && (
        <div className="toolbar">
          <AddReceipt className="button quiet" canDrop />
        </div>
      )}
      {isEmpty && <p className="nothing">{t`Empty. The cat checked.`}</p>}
      <WaitingReceipts userId={userId} />
      {mailbox && mailbox.backupProblem !== null && (
        <Section title={t`Your backup`}>
          <ul className="rows">
            <li className="row">
              <span className="grow">
                <span className="name">{t`It needs a look`}</span>
                <span className="soft">{say(mailbox.backupProblem)}</span>
              </span>
              <Link className="button quiet" to="/backup">{t`Fix it`}</Link>
            </li>
          </ul>
        </Section>
      )}
      {mailbox && mailbox.invitations.length > 0 && (
        <Section title={t`Invitations`}>
          <ul className="rows">
            {mailbox.invitations.map(({ id, clusterName, invitedBy, role }) => (
              <li key={id} className="row">
                <span className="grow">
                  <span className="name">{clusterName}</span>
                  <span className="soft">{tx`${invitedBy ?? t`Someone`} invited you as ${say(role)}`}</span>
                </span>
                <button
                  type="button"
                  className="button quiet"
                  disabled={accept.isBusy}
                  onClick={() => accept.run(id)}
                >{t`Join`}</button>
              </li>
            ))}
          </ul>
          <Problem error={accept.error} />
        </Section>
      )}
      {mailbox && mailbox.bills.length > 0 && (
        <Section title={t`Bills for every property`}>
          <ul className="rows">
            {mailbox.bills.map(({ id, title, amount, due }) => (
              <li key={id} className="row">
                <span className="grow">
                  <span className="name">{title}</span>
                  <span className={isLate(due, today) ? 'late' : 'soft'}>{deadline(due, today)}</span>
                </span>
                {amount !== null && <span className="number">{dollars(amount)}</span>}
                <Link className="button quiet" to="/bills">{t`Pay it`}</Link>
              </li>
            ))}
          </ul>
        </Section>
      )}
      {mailbox && mailbox.drafts.length > 0 && (
        <Section title={t`Found in your records`}>
          <ul className="rows">
            {mailbox.drafts.map((drafts) => (
              <li key={drafts.clusterId} className="row">
                <span className="grow">
                  <span className="name">{recordWords(drafts)}</span>
                  <span className="soft">
                    {[
                      drafts.agent && t`Drafted by ${drafts.agent}`,
                      clusters.length > 1 && clusters.find(({ id }) => id === drafts.clusterId)?.name,
                    ]
                      .filter(Boolean)
                      .join(t`, `)}
                  </span>
                </span>
                <Link className="button quiet" to={`/drafts/${drafts.clusterId}`}>{t`Check them`}</Link>
              </li>
            ))}
          </ul>
        </Section>
      )}
      {mailbox && mailbox.requests.length > 0 && (
        <Section title={t`Your AI is asking`}>
          <ul className="rows">
            {mailbox.requests.map(({ id, title, agent, due }) => (
              <li key={id} className="row">
                <span className="grow">
                  <span className="name">{title}</span>
                  <span className="soft">{tx`${agent}, answer ${deadline(due, today)}`}</span>
                </span>
                <Link className="button quiet" to={`/approvals/${id}`}>{t`Review`}</Link>
              </li>
            ))}
          </ul>
        </Section>
      )}
      {mailbox && mailbox.unfiledReceipts > 0 && clusters.length > 0 && <OfferReading />}
      {clusters.map((cluster) => (
        <ReceiptsToFile
          key={cluster.id}
          cluster={cluster}
          title={clusters.length > 1 ? t`Receipts for ${cluster.name}` : t`Receipts to file`}
          today={today}
        />
      ))}
      {clusters.map((cluster) => (
        <EmailedReceipts
          key={cluster.id}
          clusterId={cluster.id}
          title={clusters.length > 1 ? t`Email receipts for ${cluster.name}` : t`Email your receipts`}
        />
      ))}
    </Page>
  );
}

function ReceiptsToFile({ cluster, title, today }: { cluster: Cluster; title: string; today: string }) {
  const clusterId = cluster.id;
  const waiting = { clusterId, kind: 'receipt', isUnfiled: true, limit: 100 };
  const { data: files } = useRead('list_files', waiting);
  const { data: answer, reload: reloadReading } = useRead('get_receipt_reading');
  const { data: expenses } = useRead('list_expenses', { clusterId, limit: MOST_ROWS });
  const properties = usePropertyNames(clusterId);
  const { homes } = useHomes();
  const [chosen, setChosen] = useState<string | null>(null);
  const [start, setStart] = useState<Draft | null>(null);
  const [first] = files ?? [];
  const current = files?.find(({ id }) => id === chosen) ?? first;
  // Stays on this one when newer receipts come in, so that what is being typed isn't lost.
  if (current && current.id !== chosen) setChosen(current.id);
  const following = files?.find((file) => file !== current);
  const reader = useReceiptReader(answer?.reading, current, following, reloadReading);
  if (!files || !current || !expenses || !properties || !homes) return null;
  return (
    <Section title={title} action={<p className="soft">{tx`${plural(files.length, 'receipt')} left`}</p>}>
      {files.length > 1 && (
        <ul className="picks">
          {files.map((file) => (
            <li key={file.id}>
              <button
                type="button"
                aria-label={file.name}
                aria-current={file === current}
                onClick={() => setChosen(file.id)}
              >
                <FileThumb file={file} />
              </button>
            </li>
          ))}
        </ul>
      )}
      <FileReceipt
        key={current.id}
        file={current}
        start={start ?? emptyDraft(today, onlyId(properties))}
        properties={properties}
        homes={homes.filter((home) => home.clusterId === clusterId)}
        past={expenses.expenses}
        today={today}
        reading={answer?.reading}
        reader={reader}
        onFiled={setStart}
      />
    </Section>
  );
}

const inColumn = (name: InputName, label: string, input: ReactElement, doubt?: Doubt) => (
  <div key={name} className={`field cell-${name}${doubt ? ' doubtful' : ''}`}>
    {/* biome-ignore lint/a11y/noLabelWithoutControl: the input is passed in */}
    <label>
      <span className="with-doubt">
        {label} <DoubtMark doubt={doubt} />
      </span>
      {input}
    </label>
  </div>
);

interface FileReceiptProps {
  file: ListedFile;
  start: Draft;
  properties: PropertyChoice[];
  homes: HomeProperty[];
  past: Expense[];
  today: string;
  reading: ReceiptReading | null | undefined;
  reader: Reader;
  onFiled: (next: Draft) => void;
}

function FileReceipt(props: FileReceiptProps) {
  const { file, properties, homes, past, today, reading, reader, onFiled } = props;
  const { read } = reader;
  const [start] = useState(props.start);
  const [draft, setDraft] = useState(start);
  const [isFilledIn, setFilledIn] = useState(false);
  if (read?.problem === null && !isFilledIn) {
    setFilledIn(true);
    setDraft(fillIn(draft, start, read, { past, homes }));
  }
  const doubts: Doubts = read?.problem === null ? doubtsAbout(draft, start, read, homes) : {};
  const twin = findTwin(draft, past);
  const filed = twin ? undefined : findFiled(draft, past);
  /** Kept so that trying again after a lost connection does not add the expense twice. */
  const created = useRef<string | null>(null);
  const attachTo = (expenseId: string) => op('update_file', { fileId: file.id, expenseId });
  /** Somebody else, or ypuf by itself, can have filed it while this form was open. */
  const requireWaiting = async () => {
    const { clusterId, id: fileId } = file;
    const waiting = await op<ListedFile[]>('list_files', {
      clusterId,
      kind: 'receipt',
      isUnfiled: true,
      limit: MOST_ROWS,
    });
    if (waiting.some(({ id }) => id === fileId)) return;
    throw new ApiError('conflict', t`This one is filed already. Reload the page to see what’s left.`);
  };

  const save = useAction(async () => {
    const fields = toFields(draft);
    if (created.current) await op('update_expense', { expenseId: created.current, ...fields });
    else {
      await requireWaiting();
      created.current = (await op('create_expense', { clusterId: file.clusterId, ...fields })).id;
    }
    await attachTo(created.current);
    onFiled(nextDraft(draft));
  });
  /** From then on, the expense it went to has a receipt: this one. */
  const [isAttached, setAttached] = useState(false);
  const attach = useAction(async (expenseId: string) => {
    setAttached(true);
    await attachTo(expenseId);
    onFiled(nextDraft(draft));
  });
  const submit = (event: FormEvent) => {
    event.preventDefault();
    void save.run();
  };
  return (
    <div className="file-receipt">
      <Preview file={file} isReading={reader.isReading} />
      <form className="form" onSubmit={submit}>
        <ReadingNote reader={reader} reading={reading} hasDoubts={Object.keys(doubts).length > 0} />
        <ExpenseInputs
          clusterId={file.clusterId}
          draft={draft}
          onChange={setDraft}
          properties={properties}
          past={past}
          place={(name, label, input) =>
            name === 'name' ? (
              <Fragment key={name}>
                {inColumn(name, label, input)}
                <TaxLineInputs draft={draft} onChange={setDraft} />
                {doubts.category && read?.category && (
                  <p className="hint doubt">
                    <LitWindow />
                    {t`The receipt looks like ${CATEGORIES[read.category].label}.`}
                  </p>
                )}
              </Fragment>
            ) : (
              inColumn(name, label, input, doubts[name])
            )
          }
        />
        {draft.category && <p className="hint">{tx`Covers ${CATEGORIES[draft.category].covers}.`}</p>}
        {twin && !created.current && (
          <div className="twin">
            <p>{tx`You already entered ${dollars(twin.amount)}${twin.vendor && t` to ${twin.vendor}`} on ${dayName(twin.spentOn, today)}, with no receipt.`}</p>
            <button
              type="button"
              className="button quiet"
              disabled={attach.isBusy}
              onClick={() => attach.run(twin.id)}
            >{t`Attach it to that one`}</button>
          </div>
        )}
        {filed && !created.current && !isAttached && (
          <div className="twin">
            <p>{tx`You already filed ${dollars(filed.paymentTotal ?? filed.amount)} to ${filed.vendor} on ${dayName(filed.spentOn, today)}, with its receipt. If this is the same one, throw it away.`}</p>
          </div>
        )}
        <div className="form-actions">
          <button type="submit" className="button" disabled={save.isBusy || attach.isBusy}>
            {save.isBusy ? t`Filing…` : t`File it`}
          </button>
          {!created.current && (
            <SplitPayment
              clusterId={file.clusterId}
              properties={properties}
              past={past}
              draft={draft}
              onStart={requireWaiting}
              onDone={async ({ id, spentOn }) => {
                created.current = id;
                await attachTo(id);
                onFiled(nextDraft({ ...draft, spentOn }));
              }}
            />
          )}
          <OfferWorkAdvice
            clusterId={file.clusterId}
            draft={draft}
            isRecorded={created.current !== null}
            onChange={setDraft}
          />
          <DeleteFile file={file}>{t`Throw it away`}</DeleteFile>
        </div>
        <Problem error={save.error ?? attach.error} />
      </form>
    </div>
  );
}

function Preview({ file, isReading }: { file: ListedFile; isReading: boolean }) {
  return (
    <figure className={isReading ? 'preview reading' : 'preview'}>
      <div className="picture">
        {file.contentType === 'application/pdf' ? (
          <iframe src={fileUrl(file.id)} title={file.name} />
        ) : (
          <a href={fileUrl(file.id)} target="_blank" rel="noreferrer">
            <FileThumb file={file} alt={t`The receipt. Opens full size.`} isLarge />
          </a>
        )}
      </div>
      <figcaption>
        <a href={fileUrl(file.id)} target="_blank" rel="noreferrer">
          {file.name}
        </a>
        {file.emailedBy && t`, emailed by ${file.emailedBy}`}
      </figcaption>
    </figure>
  );
}
