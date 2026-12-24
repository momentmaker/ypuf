import { type FormEvent, useEffect, useState } from 'react';
import { type AgentLogin, loginMessage } from '../../shared/agent-login.ts';
import { op } from '../api.ts';
import { useAction, useRead } from '../data.ts';
import { textLink } from '../links.ts';
import { useSite } from '../site.tsx';
import { CopyText, SayToAi } from './CopyText.tsx';
import { Field, Problem } from './Field.tsx';
import { Icon } from './Icon.tsx';

const LOOK_AGAIN_MS = 4000;

/** For an AI with a phone number and a vault, and no connectors, such as Instinct. */
export function AiLogin() {
  const { data: agents, reload } = useRead('list_agents');
  const [name, setName] = useState('Instinct');
  const [onlyLooks, setOnlyLooks] = useState(false);
  const [login, setLogin] = useState<AgentLogin | null>(null);
  const make = useAction(async () => {
    setLogin(await op<AgentLogin>('create_agent_login', { name, canWrite: !onlyLooks }));
  });
  const isIn = login !== null && agents?.find(({ id }) => id === login.id)?.isExpected === false;
  const isWaiting = login !== null && !isIn;
  useEffect(() => {
    if (!isWaiting) return;
    const timer = setInterval(reload, LOOK_AGAIN_MS);
    return () => clearInterval(timer);
  }, [isWaiting, reload]);

  if (login && isIn) {
    return (
      <div className="ai-login">
        <p className="told-in" role="status">
          <Icon name="check" />
          {login.name} is in.
        </p>
        <SayToAi text="What needs me at my rentals this month?">Try texting it:</SayToAi>
      </div>
    );
  }
  if (login) return <SaveInVault login={login} />;
  const submit = (event: FormEvent) => {
    event.preventDefault();
    void make.run();
  };
  return (
    <form className="ai-login" onSubmit={submit}>
      <p>
        Does yours have a phone number instead, like Instinct? Make it a login of its own, and save that in
        its vault. It can then text your tenants, once you say yes.
      </p>
      <Field label="What’s it called?">
        {(ids) => (
          <input
            {...ids}
            required
            maxLength={60}
            autoComplete="off"
            value={name}
            onChange={(event) => setName(event.target.value)}
          />
        )}
      </Field>
      <label className="check">
        <input type="checkbox" checked={onlyLooks} onChange={(event) => setOnlyLooks(event.target.checked)} />
        Only let it look, not change or send anything
      </label>
      <div className="form-actions">
        <button type="submit" className="button quiet" disabled={make.isBusy}>
          {make.isBusy ? 'One moment…' : 'Make its login'}
        </button>
      </div>
      <Problem error={make.error} />
    </form>
  );
}

function SaveInVault({ login: { name, key } }: { login: AgentLogin }) {
  const site = useSite();
  const { origin } = window.location;
  const message = loginMessage(origin, site?.isDemo ?? false);
  const fields = [
    ['Website', `${origin}/agent`],
    ['Username', name],
    ['Password', key],
  ] as const;
  return (
    <div className="ai-login">
      <h3>1. Text {name} this</h3>
      <p className="letter">{message}</p>
      <div className="form-actions">
        <a className="button" href={textLink('', message)}>
          Text it
        </a>
        <CopyText text={message} />
      </div>
      <h3>2. Open the vault link it sends you, and save this login there</h3>
      <dl className="facts login-fields">
        {fields.map(([label, value]) => (
          <div key={label}>
            <dt>{label}</dt>
            <dd>
              <code>{value}</code>
              <CopyText text={value} label={`Copy ${label.toLowerCase()}`} />
            </dd>
          </div>
        ))}
      </dl>
      <p className="soft after">
        Keep this page open until it’s saved, because we can’t show the password again. Don’t text it.
      </p>
      <p className="soft after" role="status">
        Waiting for {name} to sign in.
      </p>
    </div>
  );
}
