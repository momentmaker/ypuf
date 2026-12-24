import { useEffect, useState } from 'react';
import { t } from '../../shared/translate.ts';
import { Icon } from './Icon.tsx';

const SHOWN_FOR_MS = 2000;

interface CopyTextProps {
  text: string;
  label?: string;
  className?: string;
}

export function CopyText({ text, label = t`Copy`, className = 'text-button' }: CopyTextProps) {
  const [state, setState] = useState<'ready' | 'copied' | 'failed'>('ready');
  useEffect(() => {
    if (state !== 'copied') return;
    const timer = setTimeout(() => setState('ready'), SHOWN_FOR_MS);
    return () => clearTimeout(timer);
  }, [state]);
  const copy = () =>
    navigator.clipboard.writeText(text).then(
      () => setState('copied'),
      () => setState('failed'),
    );
  return (
    <button type="button" className={`${className} copy`} onClick={copy} aria-live="polite">
      <Icon name={state === 'copied' ? 'check' : 'copy'} size={18} />
      {state === 'copied' ? t`Copied` : state === 'failed' ? t`Select it and copy` : label}
    </button>
  );
}

/** Where an AI connects to this site. */
export function AgentAddress() {
  const address = new URL('/mcp', window.location.origin).toString();
  return (
    <p className="address">
      <code>{address}</code>
      <CopyText text={address} />
    </p>
  );
}

/** Words an owner can give to their own AI. */
export function SayToAi({ children, text }: { children: string; text: string }) {
  return (
    <div className="say-to-ai">
      <p>{children}</p>
      <blockquote>{text}</blockquote>
      <CopyText text={text} />
    </div>
  );
}
