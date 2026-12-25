import { type FormEvent, useState } from 'react';
import { useNavigate } from 'react-router';
import { listOf } from '../../shared/format.ts';
import { firstNamesOf } from '../../shared/letters.ts';
import type { Tenant } from '../../shared/records.ts';
import type { Signatory } from '../../shared/signing.ts';
import { t } from '../../shared/translate.ts';
import { useAction } from '../data.ts';
import { Field, Problem } from './Field.tsx';
import './send-to-sign.css';

export interface DemoLink {
  name: string;
  link: string;
}

interface SendToSignProps {
  people: Signatory[];
  /** Where the addresses come from. */
  tenants: Tenant[];
  /** What has to happen first. Null when it can go out. */
  missing: string | null;
  onSend: (emails: Record<string, string>) => Promise<{ id: string; links?: DemoLink[] }>;
}

/** Asks where the links go, and says what is still missing. */
export function SendToSign({ people, tenants, missing, onSend }: SendToSignProps) {
  const navigate = useNavigate();
  const emailOf = (name: string) =>
    tenants.find((tenant) => tenant.name.toLowerCase() === name.toLowerCase())?.email ?? '';
  const [isOpen, setOpen] = useState(false);
  const [emails, setEmails] = useState<Record<string, string>>(() =>
    Object.fromEntries(people.map(({ name, role }) => [name, role === 'Tenant' ? emailOf(name) : ''])),
  );
  const send = useAction(async () => {
    const { id, links } = await onSend(emails);
    navigate(`/signings/${id}`, { state: { links } });
  });
  if (!isOpen) {
    return (
      <p className="no-print">
        <button type="button" className="button quiet" onClick={() => setOpen(true)}>
          {t`Send it to sign`}
        </button>
      </p>
    );
  }
  const landlords = people.filter(({ role }) => role === 'Landlord');
  const signing = people.filter(({ role }) => role === 'Tenant');
  const submit = (event: FormEvent) => {
    event.preventDefault();
    void send.run();
  };
  return (
    <form className="send-to-sign no-print" onSubmit={submit}>
      {missing !== null ? (
        <p>{missing}</p>
      ) : (
        <>
          <p>{t`Each tenant gets a link by email and signs on their phone or computer, without an account. You sign last, and nothing counts before that. Then everyone gets the signed PDF.`}</p>
          <div className="send-emails">
            {signing.map(({ name }) => (
              <EmailFor key={name} name={name} isNeeded email={emails[name] ?? ''} onType={setEmails} />
            ))}
            {landlords.slice(1).map(({ name }) => (
              <EmailFor key={name} name={name} email={emails[name] ?? ''} onType={setEmails} />
            ))}
          </div>
        </>
      )}
      <div className="form-actions">
        {missing === null && (
          <button type="submit" className="button" disabled={send.isBusy}>
            {send.isBusy
              ? t`Sending…`
              : t`Send it to ${listOf(signing.map(({ name }) => firstNamesOf([{ name, email: null, phone: null }])))}`}
          </button>
        )}
        <button type="button" className="text-button" onClick={() => setOpen(false)}>
          {t`Never mind`}
        </button>
      </div>
      <Problem error={send.error} />
    </form>
  );
}

interface EmailForProps {
  name: string;
  email: string;
  isNeeded?: boolean;
  onType: (change: (before: Record<string, string>) => Record<string, string>) => void;
}

function EmailFor({ name, email, isNeeded = false, onType }: EmailForProps) {
  return (
    <Field
      label={t`Email of ${name}`}
      {...(!isNeeded && { hint: t`Leave it empty if you sign for them here in ypuf.` })}
    >
      {(ids) => (
        <input
          {...ids}
          type="email"
          required={isNeeded}
          value={email}
          onChange={(event) => onType((before) => ({ ...before, [name]: event.target.value }))}
        />
      )}
    </Field>
  );
}
