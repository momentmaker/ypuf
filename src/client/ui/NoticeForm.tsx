import { type FormEvent, useState } from 'react';
import {
  NOTICE_KINDS,
  NOTICE_WAYS,
  type Notice,
  type NoticeKind,
  type NoticeWay,
} from '../../shared/notices.ts';
import type { Answers } from '../../shared/papers/paper.ts';
import { t } from '../../shared/translate.ts';
import { op } from '../api.ts';
import { useAction } from '../data.ts';
import { WAYS } from '../notices.ts';
import { kindOf, useUploads } from '../uploads.ts';
import { Field, Problem } from './Field.tsx';
import { FilePicker } from './FilePicker.tsx';
import { FileThumb } from './FileThumb.tsx';
import { Icon } from './Icon.tsx';
import './notices.css';

const KINDS: Record<NoticeKind, string> = {
  pay_or_vacate: t`To pay the rent or leave`,
  vacate: t`To leave`,
  other: t`Something else`,
};

type What =
  /** One that's noted already, to fix how it was given. */
  | { notice: Notice }
  /** One that ypuf wrote with these answers. */
  | { kind: NoticeKind; answers: Answers }
  /** One from somebody else, such as a lawyer. */
  | null;

interface NoticeFormProps {
  clusterId: string;
  leaseId: string;
  what: What;
  givenOn: string;
  givenBy: string;
  /** For the paper beside it, which counts from that day. */
  onGivenOn?: (day: string) => void;
  onDone: () => void;
  onClose: () => void;
}

/** When and how they got it. A court asks for both. */
export function NoticeForm({
  clusterId,
  leaseId,
  what,
  onGivenOn,
  onDone,
  onClose,
  ...start
}: NoticeFormProps) {
  const before = what && 'notice' in what ? what.notice : null;
  // ypuf only has what the owner typed about it, so all of that can be fixed.
  const isFromElsewhere = before?.paper === null;
  const [kind, setKind] = useState<NoticeKind>('pay_or_vacate');
  const [title, setTitle] = useState(before?.title ?? '');
  const [leaveBy, setLeaveBy] = useState(before?.leaveBy ?? '');
  const [givenOn, setGivenOn] = useState(before?.givenOn ?? start.givenOn);
  const [givenAt, setGivenAt] = useState(before?.givenAt ?? '');
  const [how, setHow] = useState<NoticeWay>(before?.how ?? 'hand');
  const [details, setDetails] = useState(before?.details ?? '');
  const [givenBy, setGivenBy] = useState(before ? (before.givenBy ?? '') : start.givenBy);
  const [files, setFiles] = useState<Notice['files']>(before?.files ?? []);
  const add = useUploads(
    (file) => ({ clusterId, leaseId, kind: kindOf(file) }),
    async (added) => setFiles((all) => [...all, ...added]),
  );
  const save = useAction(async () => {
    const given = {
      givenOn,
      givenAt: givenAt || null,
      how,
      details: details.trim() || null,
      givenBy: givenBy.trim() || null,
      fileIds: files.map(({ id }) => id),
    };
    const own = isFromElsewhere && { title: title.trim(), leaveBy: leaveBy || null };
    if (before) await op('update_notice', { noticeId: before.id, ...own, ...given });
    else if (what && 'answers' in what) await op('record_notice', { leaseId, ...what, ...given });
    else {
      const name = kind === 'other' && { title: title.trim() };
      await op('record_notice', { leaseId, kind, ...name, leaveBy: leaveBy || null, ...given });
    }
    onDone();
  });
  const submit = (event: FormEvent) => {
    event.preventDefault();
    void save.run();
  };
  return (
    <form className="inline-form" onSubmit={submit}>
      {what === null && (
        <Field label={t`What it says`}>
          {(ids) => (
            <select {...ids} value={kind} onChange={(event) => setKind(event.target.value as NoticeKind)}>
              {NOTICE_KINDS.map((id) => (
                <option key={id} value={id}>
                  {KINDS[id]}
                </option>
              ))}
            </select>
          )}
        </Field>
      )}
      {(isFromElsewhere || (what === null && kind === 'other')) && (
        <Field label={t`What the paper is called`}>
          {(ids) => (
            <input
              {...ids}
              required
              maxLength={120}
              value={title}
              onChange={(event) => setTitle(event.target.value)}
            />
          )}
        </Field>
      )}
      {(isFromElsewhere || what === null) && (
        <Field label={t`The last day it gives them`}>
          {(ids) => (
            <input
              {...ids}
              type="date"
              value={leaveBy}
              onChange={(event) => setLeaveBy(event.target.value)}
            />
          )}
        </Field>
      )}
      <Field
        label={t`The day they got it`}
        {...(how === 'mail' && { hint: t`The day it came, not the day you sent it.` })}
      >
        {(ids) => (
          <input
            {...ids}
            type="date"
            required
            value={givenOn}
            onChange={(event) => {
              setGivenOn(event.target.value);
              onGivenOn?.(event.target.value);
            }}
          />
        )}
      </Field>
      <Field label={t`About what time`}>
        {(ids) => (
          <input {...ids} type="time" value={givenAt} onChange={(event) => setGivenAt(event.target.value)} />
        )}
      </Field>
      <Field label={t`How they got it`} className="wide">
        {(ids) => (
          <select {...ids} value={how} onChange={(event) => setHow(event.target.value as NoticeWay)}>
            {NOTICE_WAYS.map((id) => (
              <option key={id} value={id}>
                {WAYS[id].label}
              </option>
            ))}
          </select>
        )}
      </Field>
      <Field label={WAYS[how].ask}>
        {(ids) => (
          <input
            {...ids}
            maxLength={300}
            value={details}
            onChange={(event) => setDetails(event.target.value)}
          />
        )}
      </Field>
      <Field label={t`Who gave it to them`}>
        {(ids) => (
          <input
            {...ids}
            maxLength={120}
            autoComplete="off"
            value={givenBy}
            onChange={(event) => setGivenBy(event.target.value)}
          />
        )}
      </Field>
      <div className="wide notice-photos">
        {files.length > 0 && (
          <ul>
            {files.map((file) => (
              <li key={file.id}>
                <FileThumb file={file} alt={file.name} />
                <button
                  type="button"
                  aria-label={t`Leave out ${file.name}`}
                  onClick={() => setFiles(files.filter(({ id }) => id !== file.id))}
                >
                  <Icon name="close" size={16} />
                </button>
              </li>
            ))}
          </ul>
        )}
        <FilePicker
          className="text-button"
          isBusy={add.isBusy}
          busyWords={add.words}
          isMultiple
          onPick={add.run}
        >{t`Add photos of it`}</FilePicker>
        <p className="hint">{t`The signed paper, and how they got it.`}</p>
        <Problem error={add.error} />
      </div>
      <div className="form-actions">
        <button type="submit" className="button" disabled={save.isBusy || add.isBusy}>
          {save.isBusy ? t`Saving…` : t`Save`}
        </button>
        <button type="button" className="text-button" onClick={onClose}>{t`Cancel`}</button>
      </div>
      <Problem error={save.error} />
    </form>
  );
}
