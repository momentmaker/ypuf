import { type FormEvent, type ReactNode, useState } from 'react';
import type { PublicHome } from '../../shared/taxes.ts';
import { reminders } from '../api.ts';
import { useAction } from '../data.ts';
import { useSite } from '../site.tsx';
import { Problem } from './Field.tsx';
import './tell-me.css';
import { t } from '../../shared/translate.ts';

interface TellMeProps {
  /** Which home to write about. Null is only about the day ypuf opens. */
  home: PublicHome | null;
  label: string;
  /** What they get for their address. */
  children: ReactNode;
  onAsked: (email: string) => void;
}

/** A stranger leaves an email address, to hear from us once. */
export function TellMe({ home, label, children, onAsked }: TellMeProps) {
  const site = useSite();
  const [email, setEmail] = useState('');
  const [wantsOpening, setWantsOpening] = useState(home === null);
  const ask = useAction(async () => {
    await reminders.ask({
      email: email.trim(),
      wantsOpening,
      ...(home && { home: { county: home.county, account: home.account } }),
    });
    onAsked(email.trim());
  });
  const submit = (event: FormEvent) => {
    event.preventDefault();
    void ask.run();
  };
  return (
    <form className="tell-me" onSubmit={submit}>
      <div className="tell-me-line">
        <label>
          <span className="unseen">{t`Your email`}</span>
          <input
            className="input"
            type="email"
            name="email"
            autoComplete="email"
            placeholder="you@example.com"
            required
            maxLength={254}
            value={email}
            onChange={(event) => setEmail(event.target.value)}
          />
        </label>
        <button type="submit" className="button" disabled={ask.isBusy}>
          {ask.isBusy ? t`Sending…` : label}
        </button>
      </div>
      {home && site?.isOpeningSoon && (
        <label className="tell-me-too">
          <input
            type="checkbox"
            checked={wantsOpening}
            onChange={(event) => setWantsOpening(event.target.checked)}
          />
          {t`And tell me the day ypuf opens`}
        </label>
      )}
      <p className="tell-me-small">{children}</p>
      <Problem error={ask.error} />
    </form>
  );
}
