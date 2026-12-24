import { type FormEvent, Fragment, type ReactElement, useRef, useState } from 'react';
import { Link } from 'react-router';
import { CATEGORIES } from '../../shared/categories.ts';
import { dayName, deadline, isLate, localDate, plural, recordWords } from '../../shared/format.ts';
import { dollars } from '../../shared/money.ts';
import type { Cluster, Expense, ListedFile } from '../../shared/records.ts';
import { useWritableClusters } from '../account.tsx';
import { op } from '../api.ts';
import { useAction, useRead } from '../data.ts';
import { type Draft, emptyDraft, findTwin, nextDraft, toFields } from '../draft.ts';
import { usePropertyNames } from '../properties.ts';
import { MailboxOnStrip } from '../street/scenes.tsx';
import { isMailEmpty } from '../street/words.ts';
import { Confirm } from '../ui/Confirm.tsx';
import { EmailedReceipts } from '../ui/EmailedReceipts.tsx';
import { ExpenseInputs, type InputName, type PropertyChoice, TaxLineInputs } from '../ui/ExpenseInputs.tsx';
import { Problem } from '../ui/Field.tsx';
import { FileThumb, fileUrl } from '../ui/FileThumb.tsx';
import { Section } from '../ui/Section.tsx';
import { Page } from '../ui/Shell.tsx';
import { SplitPayment } from '../ui/SplitPayment.tsx';
import { OfferWorkAdvice } from '../ui/WorkAdvice.tsx';

const MOST_ROWS = 500;

export function MailboxPage() {
  const today = localDate(new Date());
  const { data: home, error } = useRead('get_home', { today });
  const clusters = useWritableClusters();
  const accept = useAction((invitationId: string) => op('accept_invitation', { invitationId }));
  const mailbox = home?.mailbox;
  return (
    <Page title="Mailbox" back={{ to: '/', label: 'Home' }} scene={<MailboxOnStrip />}>
      <Problem error={error} />
      {mailbox && isMailEmpty(mailbox) && <p className="nothing">Empty. The cat checked.</p>}
      {mailbox && mailbox.backupProblem !== null && (
        <Section title="Your backup">
          <ul className="rows">
            <li className="row">
              <span className="grow">
                <span className="name">It needs a look</span>
                <span className="soft">{mailbox.backupProblem}</span>
              </span>
              <Link className="button quiet" to="/backup">
                Fix it
              </Link>
            </li>
          </ul>
        </Section>
      )}
      {mailbox && mailbox.invitations.length > 0 && (
        <Section title="Invitations">
          <ul className="rows">
            {mailbox.invitations.map(({ id, clusterName, invitedBy, role }) => (
              <li key={id} className="row">
                <span className="grow">
                  <span className="name">{clusterName}</span>
                  <span className="soft">
                    {invitedBy ?? 'Someone'} invited you as {role}
                  </span>
                </span>
                <button
                  type="button"
                  className="button quiet"
                  disabled={accept.isBusy}
                  onClick={() => accept.run(id)}
                >
                  Join
                </button>
              </li>
            ))}
          </ul>
          <Problem error={accept.error} />
        </Section>
      )}
      {mailbox && mailbox.bills.length > 0 && (
        <Section title="Bills for every property">
          <ul className="rows">
            {mailbox.bills.map(({ id, title, amount, due }) => (
              <li key={id} className="row">
                <span className="grow">
                  <span className="name">{title}</span>
                  <span className={isLate(due, today) ? 'late' : 'soft'}>{deadline(due, today)}</span>
                </span>
                {amount !== null && <span className="number">{dollars(amount)}</span>}
                <Link className="button quiet" to="/bills">
                  Pay it
                </Link>
              </li>
            ))}
          </ul>
        </Section>
      )}
      {mailbox && mailbox.drafts.length > 0 && (
        <Section title="Found in your records">
          <ul className="rows">
            {mailbox.drafts.map((drafts) => (
              <li key={drafts.clusterId} className="row">
                <span className="grow">
                  <span className="name">{recordWords(drafts)}</span>
                  <span className="soft">
                    {[
                      drafts.agent && `Drafted by ${drafts.agent}`,
                      clusters.length > 1 && clusters.find(({ id }) => id === drafts.clusterId)?.name,
                    ]
                      .filter(Boolean)
                      .join(', ')}
                  </span>
                </span>
                <Link className="button quiet" to={`/drafts/${drafts.clusterId}`}>
                  Check them
                </Link>
              </li>
            ))}
          </ul>
        </Section>
      )}
      {mailbox && mailbox.requests.length > 0 && (
        <Section title="Your AI is asking">
          <ul className="rows">
            {mailbox.requests.map(({ id, title, agent, due }) => (
              <li key={id} className="row">
                <span className="grow">
                  <span className="name">{title}</span>
                  <span className="soft">
                    {agent}, answer {deadline(due, today)}
                  </span>
                </span>
                <Link className="button quiet" to={`/approvals/${id}`}>
                  Review
                </Link>
              </li>
            ))}
          </ul>
        </Section>
      )}
      {clusters.map((cluster) => (
        <ReceiptsToFile
          key={cluster.id}
          cluster={cluster}
          title={clusters.length > 1 ? `Receipts for ${cluster.name}` : 'Receipts to file'}
          today={today}
        />
      ))}
      {clusters.map((cluster) => (
        <EmailedReceipts
          key={cluster.id}
          clusterId={cluster.id}
          title={clusters.length > 1 ? `Email receipts for ${cluster.name}` : 'Email your receipts'}
        />
      ))}
    </Page>
  );
}

function ReceiptsToFile({ cluster, title, today }: { cluster: Cluster; title: string; today: string }) {
  const clusterId = cluster.id;
  const { data: files } = useRead('list_files', { clusterId, kind: 'receipt', isUnfiled: true, limit: 100 });
  const { data: expenses } = useRead('list_expenses', { clusterId, limit: MOST_ROWS });
  const properties = usePropertyNames(clusterId);
  const [chosen, setChosen] = useState<string | null>(null);
  const [start, setStart] = useState<Draft | null>(null);
  const [first] = files ?? [];
  const current = files?.find(({ id }) => id === chosen) ?? first;
  if (!files || !current || !expenses || !properties) return null;
  return (
    <Section title={title} action={<p className="soft">{plural(files.length, 'receipt')} left</p>}>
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
        start={start ?? emptyDraft(today, (properties.length === 1 && properties[0]?.id) || '')}
        properties={properties}
        past={expenses.expenses}
        today={today}
        onFiled={setStart}
      />
    </Section>
  );
}

const inColumn = (name: InputName, label: string, input: ReactElement) => (
  <div key={name} className={`field cell-${name}`}>
    {/* biome-ignore lint/a11y/noLabelWithoutControl: the input is passed in */}
    <label>
      <span>{label}</span>
      {input}
    </label>
  </div>
);

interface FileReceiptProps {
  file: ListedFile;
  start: Draft;
  properties: PropertyChoice[];
  past: Expense[];
  today: string;
  onFiled: (next: Draft) => void;
}

function FileReceipt({ file, start, properties, past, today, onFiled }: FileReceiptProps) {
  const [draft, setDraft] = useState(start);
  const twin = findTwin(draft, past);
  /** Kept so that trying again after a lost connection does not add the expense twice. */
  const created = useRef<string | null>(null);
  const attachTo = (expenseId: string) => op('update_file', { fileId: file.id, expenseId });

  const save = useAction(async () => {
    const fields = toFields(draft);
    if (created.current) await op('update_expense', { expenseId: created.current, ...fields });
    else created.current = (await op('create_expense', { clusterId: file.clusterId, ...fields })).id;
    await attachTo(created.current);
    onFiled(nextDraft(draft));
  });
  const attach = useAction(async (expenseId: string) => {
    await attachTo(expenseId);
    onFiled(nextDraft(draft));
  });
  const submit = (event: FormEvent) => {
    event.preventDefault();
    void save.run();
  };
  return (
    <div className="file-receipt">
      <Preview file={file} />
      <form className="form" onSubmit={submit}>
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
              </Fragment>
            ) : (
              inColumn(name, label, input)
            )
          }
        />
        {draft.category && <p className="hint">Covers {CATEGORIES[draft.category].covers}.</p>}
        {twin && !created.current && (
          <div className="twin">
            <p>
              You already entered {dollars(twin.amount)}
              {twin.vendor && ` to ${twin.vendor}`} on {dayName(twin.spentOn, today)}, with no receipt.
            </p>
            <button
              type="button"
              className="button quiet"
              disabled={attach.isBusy}
              onClick={() => attach.run(twin.id)}
            >
              Attach it to that one
            </button>
          </div>
        )}
        <div className="form-actions">
          <button type="submit" className="button" disabled={save.isBusy || attach.isBusy}>
            {save.isBusy ? 'Filing…' : 'File it'}
          </button>
          {!created.current && (
            <SplitPayment
              clusterId={file.clusterId}
              properties={properties}
              past={past}
              draft={draft}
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
          <Confirm
            label="Throw it away"
            question="Throw this receipt away?"
            yes="Throw it away"
            onYes={() => op('delete_file', { fileId: file.id })}
          >
            {file.name} will be gone for good.
          </Confirm>
        </div>
        <Problem error={save.error ?? attach.error} />
      </form>
    </div>
  );
}

function Preview({ file }: { file: ListedFile }) {
  return (
    <figure className="preview">
      {file.contentType === 'application/pdf' ? (
        <iframe src={fileUrl(file.id)} title={file.name} />
      ) : (
        <a href={fileUrl(file.id)} target="_blank" rel="noreferrer">
          <FileThumb file={file} alt="The receipt. Opens full size." />
        </a>
      )}
      <figcaption>
        <a href={fileUrl(file.id)} target="_blank" rel="noreferrer">
          {file.name}
        </a>
        {file.emailedBy && `, emailed by ${file.emailedBy}`}
      </figcaption>
    </figure>
  );
}
