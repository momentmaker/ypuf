import { useState } from 'react';
import { firstNamesOf, rentReminder } from '../../shared/letters.ts';
import type { Lease } from '../../shared/records.ts';
import { t } from '../../shared/translate.ts';
import { useAccount } from '../account.tsx';
import { op } from '../api.ts';
import { useAction } from '../data.ts';
import { textLink } from '../links.ts';
import { tx } from '../rich.tsx';
import type { Finished } from './NeedAction.tsx';

interface RemindByTextProps {
  leaseId: string;
  phones: { name: string; phone: string }[];
  body: string;
  /** Whether it's the first thing to do here. */
  isMain?: boolean;
  onFinish?: (finished: Finished) => void;
}

/** Opens the owner's own texting app with the reminder in it. Only they know whether it went out, so it asks. */
export function RemindByText({ leaseId, phones, body, isMain = false, onFinish }: RemindByTextProps) {
  const [step, setStep] = useState<'ready' | 'opened' | 'noted'>('ready');
  const note = useAction(async () => {
    const about = { kind: 'late_rent' };
    const { id: messageId } = await op<{ id: string }>('draft_usual_message', { leaseId, about });
    await op('text_message', { messageId });
    setStep('noted');
    onFinish?.({
      words: t`You texted ${firstNamesOf(phones.slice(0, 1).map((one) => ({ ...one, email: null })))}`,
      undo: null,
    });
  });
  const [first] = phones;
  if (!first) return null;
  if (step === 'noted') return <span className="soft">{t`Reminded today`}</span>;
  if (step === 'opened') {
    return (
      <button
        type="button"
        className={isMain ? 'do' : 'text-button'}
        disabled={note.isBusy}
        onClick={() => note.run()}
      >
        {note.isBusy ? t`Saving…` : t`It’s sent`}
      </button>
    );
  }
  return (
    <a
      className={isMain ? 'do' : 'text-button'}
      href={textLink(first.phone, body)}
      onClick={() => setStep('opened')}
    >
      {tx`Text ${firstNamesOf([{ ...first, email: null }])}`}
    </a>
  );
}

/** The same, for a page that has the whole lease. */
export function RemindAboutLease({ lease, today }: { lease: Lease; today: string }) {
  const { user } = useAccount();
  const { body } = rentReminder({ lease, sender: user.name || user.email, today });
  const phones = lease.tenants.flatMap(({ name, phone }) => (phone ? [{ name, phone }] : []));
  return <RemindByText leaseId={lease.id} phones={phones} body={body} />;
}
