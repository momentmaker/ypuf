import { type FormEvent, useState } from 'react';
import { dayName, dayOf, listOf } from '../../shared/format.ts';
import { firstNamesOf, LETTER_KINDS, type LetterKind, writeLetter } from '../../shared/letters.ts';
import type { LeaseDetail, Message } from '../../shared/records.ts';
import { t } from '../../shared/translate.ts';
import { useAccount } from '../account.tsx';
import { op } from '../api.ts';
import { useAction } from '../data.ts';
import { tx } from '../rich.tsx';
import { Confirm } from './Confirm.tsx';
import { CopyText } from './CopyText.tsx';
import { Field, Problem } from './Field.tsx';
import { LitWindow } from './Icon.tsx';
import { Section } from './Section.tsx';
import { TextThem } from './TextThem.tsx';

interface MessagesProps {
  lease: LeaseDetail;
  today: string;
  canWrite: boolean;
}

export function Messages({ lease, today, canWrite }: MessagesProps) {
  const [open, setOpen] = useState<string | null>(null);
  const close = () => setOpen(null);
  const unsent = lease.messages.filter(({ sentAt }) => sentAt === null);
  const sent = lease.messages.filter(({ sentAt }) => sentAt !== null);
  if (!canWrite && lease.messages.length === 0) return null;
  return (
    <Section
      id="messages"
      title={t`Messages`}
      action={
        canWrite &&
        open !== 'new' && (
          <button type="button" className="text-button" onClick={() => setOpen('new')}>
            {tx`Write to ${firstNamesOf(lease.tenants)}`}
          </button>
        )
      }
    >
      {open === 'new' && <NewMessage lease={lease} today={today} onClose={close} />}
      {lease.messages.length === 0 && open !== 'new' && (
        <p className="nothing">{t`Reminders, visits, and new leases. You see every word before it goes out, unless your house rules say it can.`}</p>
      )}
      <ul className="messages">
        {unsent.map((message) => (
          <li key={message.id}>
            {open === message.id ? (
              <EditMessage message={message} onClose={close} />
            ) : (
              <Unsent message={message} canWrite={canWrite} onEdit={() => setOpen(message.id)} />
            )}
          </li>
        ))}
        {sent.map(({ id, subject, body, sentAt, ...how }) => (
          <li key={id}>
            <details className="more">
              <summary>
                {subject}
                <span className="soft">
                  {' '}
                  {sentWords(how)} {dayName(dayOf(sentAt ?? ''), today)}
                </span>
              </summary>
              <p className="letter">{body}</p>
            </details>
          </li>
        ))}
      </ul>
    </Section>
  );
}

function sentWords({ sentBy, isText, to, phones }: Pick<Message, 'sentBy' | 'isText' | 'to' | 'phones'>) {
  if (isText) return t`Texted to ${listOf(phones.map(({ name }) => name))}`;
  return sentBy === 'email' ? t`Emailed to ${listOf(to)}` : t`Sent by you`;
}

interface UnsentProps {
  message: Message;
  canWrite: boolean;
  onEdit: () => void;
}

function Unsent({ message, canWrite, onEdit }: UnsentProps) {
  const { user } = useAccount();
  const { id: messageId, subject, body, to, phones, agent } = message;
  const send = useAction(() => op('send_message', { messageId }));
  const text = useAction(() => op('text_message', { messageId }));
  const mark = useAction(() => op('mark_message_sent', { messageId }));
  return (
    <article className="unsent">
      <h3>
        {agent && <LitWindow />}
        {subject}
      </h3>
      <p className="soft">
        {agent ? t`${agent} wrote this. ` : ''}
        {to.length > 0
          ? t`Not sent yet. It goes to ${listOf(to)}, and answers come to ${user.email}.`
          : t`Not sent yet. Add an email address to the lease to send it from here.`}
      </p>
      <p className="letter">{body}</p>
      {canWrite && (
        <div className="form-actions">
          {to.length > 0 && (
            <button type="button" className="button" disabled={send.isBusy} onClick={() => send.run()}>
              {send.isBusy ? t`Sending…` : t`Email it`}
            </button>
          )}
          <TextThem phones={phones} body={body} isBusy={text.isBusy} onSent={() => void text.run()} />
          <button type="button" className="text-button" onClick={onEdit}>{t`Edit`}</button>
          <CopyText text={body} />
          <button
            type="button"
            className="text-button"
            disabled={mark.isBusy}
            onClick={() => mark.run()}
          >{t`I sent it myself`}</button>
          <Confirm
            label={t`Delete`}
            isQuiet
            question={t`Delete “${subject}”?`}
            yes={t`Delete it`}
            onYes={() => op('delete_message', { messageId })}
          >{t`Nobody has received it.`}</Confirm>
        </div>
      )}
      <Problem error={send.error ?? text.error ?? mark.error} />
    </article>
  );
}

interface TextProps {
  subject: string;
  body: string;
  onChange: (part: { subject?: string; body?: string }) => void;
}

function MessageText({ subject, body, onChange }: TextProps) {
  return (
    <>
      <Field label={t`Subject`} className="wide">
        {(ids) => (
          <input
            {...ids}
            required
            maxLength={200}
            value={subject}
            onChange={(event) => onChange({ subject: event.target.value })}
          />
        )}
      </Field>
      <Field label={t`Message`} className="wide">
        {(ids) => (
          <textarea
            {...ids}
            required
            maxLength={5000}
            rows={Math.min(18, body.split('\n').length + 3)}
            value={body}
            onChange={(event) => onChange({ body: event.target.value })}
          />
        )}
      </Field>
    </>
  );
}

function NewMessage({ lease, today, onClose }: { lease: LeaseDetail; today: string; onClose: () => void }) {
  const { user } = useAccount();
  const about = { lease, sender: user.name || user.email, today };
  const [kind, setKind] = useState<LetterKind>(lease.openSince === null ? 'own' : 'reminder');
  const [text, setText] = useState(() => writeLetter(kind, about));
  const save = useAction(async () => {
    await op('draft_message', { leaseId: lease.id, ...text });
    onClose();
  });
  const submit = (event: FormEvent) => {
    event.preventDefault();
    void save.run();
  };
  return (
    <form className="inline-form letter-form" onSubmit={submit}>
      <Field label={t`What is it about?`} className="wide">
        {(ids) => (
          <select
            {...ids}
            value={kind}
            onChange={(event) => {
              const chosen = event.target.value as LetterKind;
              setKind(chosen);
              setText(writeLetter(chosen, about));
            }}
          >
            {LETTER_KINDS.map((one) => (
              <option key={one.kind} value={one.kind}>
                {one.label}
              </option>
            ))}
          </select>
        )}
      </Field>
      <MessageText {...text} onChange={(part) => setText((all) => ({ ...all, ...part }))} />
      <div className="form-actions">
        <button type="submit" className="button" disabled={save.isBusy}>
          {save.isBusy ? t`Saving…` : t`Look it over`}
        </button>
        <button type="button" className="text-button" onClick={onClose}>{t`Cancel`}</button>
      </div>
      <Problem error={save.error} />
    </form>
  );
}

function EditMessage({ message, onClose }: { message: Message; onClose: () => void }) {
  const [text, setText] = useState({ subject: message.subject, body: message.body });
  const save = useAction(async () => {
    await op('update_message', { messageId: message.id, ...text });
    onClose();
  });
  return (
    <form
      className="inline-form letter-form"
      onSubmit={(event) => {
        event.preventDefault();
        void save.run();
      }}
    >
      <MessageText {...text} onChange={(part) => setText((all) => ({ ...all, ...part }))} />
      <div className="form-actions">
        <button type="submit" className="button" disabled={save.isBusy}>
          {save.isBusy ? t`Saving…` : t`Save`}
        </button>
        <button type="button" className="text-button" onClick={onClose}>{t`Cancel`}</button>
      </div>
      <Problem error={save.error} />
    </form>
  );
}
