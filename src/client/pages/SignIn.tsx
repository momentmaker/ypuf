import { type FormEvent, useEffect, useRef, useState } from 'react';
import { Navigate, useLocation, useNavigate } from 'react-router';
import { auth, demo } from '../api.ts';
import { forgetEverything, useAction } from '../data.ts';
import { safePath, safeReturn } from '../links.ts';
import { useSite } from '../site.tsx';
import { Backdrop, Say } from '../street/Backdrop.tsx';
import { Problem } from '../ui/Field.tsx';
import { Agreement } from '../ui/PolicyLinks.tsx';
import { useDocumentTitle } from '../ui/Shell.tsx';
import { Neighbors } from './Neighbors.tsx';
import './sign-in.css';

const PENDING_KEY = 'ypuf.signing-in';

interface Pending {
  email: string;
  /** Where to go after signing in. */
  next: string;
  /** Set when an AI agent sent the person here to connect it. */
  agentRequest: string | null;
}

function readPending(): Pending | null {
  try {
    return JSON.parse(localStorage.getItem(PENDING_KEY) ?? 'null');
  } catch {
    return null;
  }
}

function readLink(hash: string): { email: string; code: string } | null {
  const params = new URLSearchParams(hash.slice(1));
  const [email, code] = [params.get('email'), params.get('code')];
  return email && code ? { email, code } : null;
}

export function SignInPage() {
  const site = useSite();
  if (!site) return <Backdrop>{null}</Backdrop>;
  return site.isDemo ? <DemoDoor /> : <EmailSignIn />;
}

/** Nobody has an address to sign in with here. Only an AI that wants in needs a stop on the way. */
function DemoDoor() {
  const { search } = useLocation();
  const params = new URLSearchParams(search);
  useDocumentTitle('Open the demo');
  const open = useAction(async () => {
    const { url } = await demo.open(search.slice(1));
    window.location.assign(safeReturn(url, window.location.href));
  });
  if (!params.has('sig')) return <Navigate to={safePath(params.get('next'))} replace />;
  return (
    <Backdrop className="sign-in">
      <main>
        <Say>
          <h1>Bring your AI in.</h1>
          <p>Open the demo first, and it gets made-up rentals of its own to look after for a day.</p>
          <button type="button" className="button" disabled={open.isBusy} onClick={() => open.run()}>
            {open.isBusy ? 'Turning on the lights…' : 'Open the demo'}
          </button>
          <Problem error={open.error} />
        </Say>
        <Neighbors />
      </main>
    </Backdrop>
  );
}

function EmailSignIn() {
  const { search, hash } = useLocation();
  const navigate = useNavigate();
  const [link] = useState(() => readLink(hash));
  const [pending, setPending] = useState(() => (link ? readPending() : null));
  const isOwnLink = link !== null && link.email === pending?.email;
  useDocumentTitle('Sign in');

  const signIn = useAction(async (email: string, code: string) => {
    const { redirect, url } = await auth.signIn(email, code, pending?.agentRequest ?? null);
    localStorage.removeItem(PENDING_KEY);
    forgetEverything();
    if (redirect) window.location.assign(safeReturn(url, window.location.href));
    else navigate(safePath(pending?.next ?? null), { replace: true });
  });
  const send = useAction(async (email: string) => {
    const params = new URLSearchParams(search);
    const next: Pending = {
      email,
      next: safePath(params.get('next')),
      agentRequest: params.has('sig') ? search.slice(1) : null,
    };
    await auth.sendCode(email);
    localStorage.setItem(PENDING_KEY, JSON.stringify(next));
    setPending(next);
  });

  const hasStarted = useRef(false);
  useEffect(() => {
    if (!isOwnLink || hasStarted.current) return;
    hasStarted.current = true;
    void signIn.run(link.email, link.code);
  }, [isOwnLink, link, signIn.run]);

  return (
    <Backdrop className="sign-in">
      <main>
        <Say>
          {link && !signIn.error ? (
            <Arrived
              email={link.email}
              isOwnLink={isOwnLink}
              isBusy={signIn.isBusy}
              onSignIn={() => signIn.run(link.email, link.code)}
            />
          ) : pending ? (
            <EnterCode
              email={pending.email}
              signIn={signIn}
              onSendAgain={() => send.run(pending.email)}
              isSending={send.isBusy}
              sendError={send.error}
              onStartOver={() => {
                signIn.clearError();
                setPending(null);
              }}
            />
          ) : (
            <EnterEmail send={send} isForAgent={new URLSearchParams(search).has('sig')} />
          )}
        </Say>
        <Neighbors />
      </main>
    </Backdrop>
  );
}

/** Someone could send you a link into their account, so a link this browser did not ask for needs a yes. */
function Arrived(props: { email: string; isOwnLink: boolean; isBusy: boolean; onSignIn: () => void }) {
  const { email, isOwnLink, isBusy, onSignIn } = props;
  if (isOwnLink) return <h1>Opening the door…</h1>;
  return (
    <>
      <h1>Is this you?</h1>
      <p>This link signs you in as {email}.</p>
      <button type="button" className="button" disabled={isBusy} onClick={onSignIn}>
        {isBusy ? 'Signing in…' : 'Yes, sign me in'}
      </button>
    </>
  );
}

type SendAction = ReturnType<typeof useAction<[string]>>;

function EnterEmail({ send, isForAgent }: { send: SendAction; isForAgent: boolean }) {
  const [email, setEmail] = useState('');
  const submit = (event: FormEvent) => {
    event.preventDefault();
    void send.run(email.trim().toLowerCase());
  };
  return (
    <>
      <h1>Come on in.</h1>
      <p>
        {isForAgent
          ? 'Sign in first, then you can connect your AI.'
          : 'We’ll email you a link. New here? Same link.'}
      </p>
      <form onSubmit={submit}>
        <label>
          <span className="unseen">Your email</span>
          <input
            className="input"
            type="email"
            name="email"
            autoComplete="email"
            placeholder="you@example.com"
            required
            value={email}
            onChange={(event) => setEmail(event.target.value)}
          />
        </label>
        <button type="submit" className="button" disabled={send.isBusy}>
          {send.isBusy ? 'Sending…' : 'Send the link'}
        </button>
      </form>
      <Problem error={send.error} />
      <Agreement by="signing in" />
    </>
  );
}

interface EnterCodeProps {
  email: string;
  signIn: ReturnType<typeof useAction<[string, string]>>;
  isSending: boolean;
  sendError: SendAction['error'];
  onSendAgain: () => void;
  onStartOver: () => void;
}

const CODE_LENGTH = 6;

function EnterCode({ email, signIn, isSending, sendError, onSendAgain, onStartOver }: EnterCodeProps) {
  const [code, setCode] = useState('');
  const submit = (event: FormEvent) => {
    event.preventDefault();
    void signIn.run(email, code);
  };
  return (
    <>
      <h1>Check your email.</h1>
      <p>We sent a link to {email}. Tap it, or type the code from the email.</p>
      <form onSubmit={submit}>
        <label>
          <span className="unseen">Code from the email</span>
          <input
            className="input code"
            name="code"
            inputMode="numeric"
            autoComplete="one-time-code"
            pattern="[0-9]{6}"
            title="The 6 numbers in the email"
            maxLength={CODE_LENGTH}
            placeholder="000000"
            required
            value={code}
            onChange={(event) => setCode(event.target.value.replace(/\D/g, ''))}
          />
        </label>
        <button type="submit" className="button" disabled={signIn.isBusy}>
          {signIn.isBusy ? 'Signing in…' : 'Sign in'}
        </button>
      </form>
      <Problem error={signIn.error ?? sendError} />
      <p>
        <button type="button" disabled={isSending} onClick={onSendAgain}>
          {isSending ? 'Sending…' : 'Send it again'}
        </button>
        <button type="button" onClick={onStartOver}>
          Use another email
        </button>
      </p>
    </>
  );
}
