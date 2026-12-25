import { type FormEvent, useState } from 'react';
import { useNavigate, useSearchParams } from 'react-router';
import { listOf } from '../../shared/format.ts';
import { firstNamesOf } from '../../shared/letters.ts';
import type { Answers, Paper } from '../../shared/papers/paper.ts';
import type { Tenant } from '../../shared/records.ts';
import { openPlaces, type SignablePaper, signersOf } from '../../shared/signing.ts';
import { t } from '../../shared/translate.ts';
import { op } from '../api.ts';
import { useAction } from '../data.ts';
import { Field, Problem } from './Field.tsx';
import './send-to-sign.css';

export interface DemoLink {
  name: string;
  link: string;
}

interface SendToSignProps {
  id: SignablePaper;
  clusterId: string;
  paper: Paper;
  answers: Answers;
  tenants: Tenant[];
}

/** Asks where the links go, and says what is still missing. */
export function SendToSign({ id, clusterId, paper, answers, tenants }: SendToSignProps) {
  const [params] = useSearchParams();
  const navigate = useNavigate();
  const people = signersOf(paper);
  const emailOf = (name: string) =>
    tenants.find((tenant) => tenant.name.toLowerCase() === name.toLowerCase())?.email ?? '';
  const [isOpen, setOpen] = useState(false);
  const [emails, setEmails] = useState<Record<string, string>>(() =>
    Object.fromEntries(people.map(({ name, role }) => [name, role === 'Tenant' ? emailOf(name) : ''])),
  );
  const send = useAction(async () => {
    const about = {
      leaseId: params.get('lease') ?? undefined,
      propertyId: params.get('property') ?? undefined,
      unitId: params.get('unit') ?? undefined,
    };
    const input = { clusterId, paper: id, ...about, answers, emails };
    const { id: signingId, links } = await op<{ id: string; links?: DemoLink[] }>('send_for_signing', input);
    navigate(`/signings/${signingId}`, { state: { links } });
  });
  const open = openPlaces(paper);
  const hasPlace = params.has('lease') || (id !== 'renewal' && params.has('property'));
  const missing = !hasPlace
    ? t`Pick the tenants above first, so ypuf knows who signs.`
    : open > 0
      ? open === 1
        ? t`One place on the paper is still empty. Tap it to fill it in.`
        : t`${open} places on the paper are still empty. Tap each one to fill it in.`
      : null;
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
