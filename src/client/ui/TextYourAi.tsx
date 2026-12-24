import { useEffect, useState } from 'react';
import { AGENT_CODE_MINUTES, type AgentCode, pairingMessage } from '../../shared/agent-codes.ts';
import { op } from '../api.ts';
import { useAction, useRead } from '../data.ts';
import { textLink } from '../links.ts';
import { CopyText, SayToAi } from './CopyText.tsx';
import { Problem } from './Field.tsx';
import { Icon } from './Icon.tsx';

const LOOK_AGAIN_MS = 4000;

interface Waiting extends AgentCode {
  /** Who was connected already, to tell who is new. */
  before: string[];
}

/** For an AI with a phone number and no connectors, such as Instinct. It gets a text with a code that works once. */
export function TextYourAi() {
  const { data: agents, reload } = useRead('list_agents');
  const [onlyLooks, setOnlyLooks] = useState(false);
  const [waiting, setWaiting] = useState<Waiting | null>(null);
  const ask = useAction(async () => {
    const made = await op<AgentCode>('create_agent_code', { canWrite: !onlyLooks });
    setWaiting({ ...made, before: agents?.map(({ id }) => id) ?? [] });
  });
  const arrived = waiting && agents?.find(({ id }) => !waiting.before.includes(id));
  const isWaiting = waiting !== null && !arrived;
  useEffect(() => {
    if (!isWaiting) return;
    const timer = setInterval(reload, LOOK_AGAIN_MS);
    return () => clearInterval(timer);
  }, [isWaiting, reload]);

  if (arrived) {
    return (
      <div className="text-your-ai">
        <p className="told-in" role="status">
          <Icon name="check" />
          {arrived.name ?? 'Your AI'} is in.
        </p>
        <SayToAi text="What needs me at my rentals this month?">Try texting it:</SayToAi>
      </div>
    );
  }
  if (waiting) {
    const message = pairingMessage(window.location.origin, waiting.code);
    return (
      <div className="text-your-ai">
        <p>Send this to your AI, the way you usually text it:</p>
        <p className="letter">{message}</p>
        <div className="form-actions">
          <a className="button" href={textLink('', message)}>
            Text it
          </a>
          <CopyText text={message} />
          <button type="button" className="text-button" disabled={ask.isBusy} onClick={() => ask.run()}>
            Get a new code
          </button>
        </div>
        <p className="soft after" role="status">
          Waiting for it. The code works once, for {AGENT_CODE_MINUTES} minutes, so it can stay in your chat.
        </p>
        <Problem error={ask.error} />
      </div>
    );
  }
  return (
    <div className="text-your-ai">
      <p>
        Does yours have a phone number instead, like Instinct? Text it one message, and it connects from its
        own computer. It can then text your tenants, once you say yes.
      </p>
      <label className="check">
        <input type="checkbox" checked={onlyLooks} onChange={(event) => setOnlyLooks(event.target.checked)} />
        Only let it look, not change or send anything
      </label>
      <div className="form-actions">
        <button type="button" className="button quiet" disabled={ask.isBusy} onClick={() => ask.run()}>
          {ask.isBusy ? 'One moment…' : 'Write that message'}
        </button>
      </div>
      <Problem error={ask.error} />
    </div>
  );
}
