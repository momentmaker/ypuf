import { type FormEvent, useEffect, useRef, useState } from 'react';
import { useLocation, useNavigate } from 'react-router';
import type { House } from '../../shared/house.ts';
import { auth } from '../api.ts';
import { forgetEverything, useAction } from '../data.ts';
import { Backdrop, Words } from '../street/Backdrop.tsx';
import { HouseOnLot } from '../street/Lot.tsx';
import { useSky } from '../street/SkyProvider.tsx';
import { Problem } from '../ui/Field.tsx';
import { useDocumentTitle } from '../ui/Shell.tsx';
import './sign-in.css';

const PENDING_KEY = 'ypuf.signing-in';

interface Pending {
  email: string;
  /** Where to go after signing in. */
  next: string;
  /** Set when an AI agent sent the person here to connect it. */
  agentRequest: string | null;
}

const NEIGHBORS: House[] = [
  { style: 'ranch', walls: '#e2cfa8', roof: '#75594c', door: '#2f7f86', trees: 'oak' },
  { style: 'farmhouse', walls: '#f4f0e6', roof: '#4a5868', door: '#c5533c', trees: 'oak' },
  { style: 'bungalow', walls: '#9fba9a', roof: '#5f4c46', door: '#e0a63a', trees: 'oak' },
  { style: 'modern', walls: '#ece4d6', roof: '#4b423d', door: '#28333f', trees: 'oak' },
  { style: 'cottage', walls: '#d98d78', roof: '#4f4a55', door: '#3f6f5f', trees: 'cypress' },
  { style: 'two_story', walls: '#b5654a', roof: '#4b423d', door: '#28333f', trees: 'oak' },
];

const WAITING_UP = 'cottage';

/** Only a path on this site, so a crafted link cannot send someone elsewhere after they sign in. */
export function safePath(path: string | null): string {
  return path && /^\/(?![/\\])/.test(path) ? path : '/';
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
  const { search, hash } = useLocation();
  const { season } = useSky();
  const navigate = useNavigate();
  const [link] = useState(() => readLink(hash));
  const [pending, setPending] = useState(() => (link ? readPending() : null));
  const isOwnLink = link !== null && link.email === pending?.email;
  useDocumentTitle('Sign in');

  const signIn = useAction(async (email: string, code: string) => {
    const { redirect, url } = await auth.signIn(email, code, pending?.agentRequest ?? null);
    localStorage.removeItem(PENDING_KEY);
    forgetEverything();
    if (redirect && url) window.location.assign(url);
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
        <section className="say">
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
        </section>
        <div className="street" aria-hidden="true">
          {NEIGHBORS.map((house) => (
            <div className={`lot ${house.style === WAITING_UP ? '' : 'off'}`} key={house.style}>
              <HouseOnLot house={house} season={season} />
              <div className="info" />
            </div>
          ))}
        </div>
      </main>
    </Backdrop>
  );
}

/** Someone could send you a link into their account, so a link this browser did not ask for needs a yes. */
function Arrived(props: { email: string; isOwnLink: boolean; isBusy: boolean; onSignIn: () => void }) {
  const { email, isOwnLink, isBusy, onSignIn } = props;
  if (isOwnLink) return <Words as="h1">Opening the door…</Words>;
  return (
    <>
      <Words as="h1">Is this you?</Words>
      <Words>This link signs you in as {email}.</Words>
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
      <Words as="h1">Come on in.</Words>
      <Words>
        {isForAgent
          ? 'Sign in first, then you can connect your AI.'
          : 'We’ll email you a link. New here? Same link.'}
      </Words>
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
      <Words as="h1">Check your email.</Words>
      <Words>We sent a link to {email}. Tap it, or type the code from the email.</Words>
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
      <Words>
        <button type="button" disabled={isSending} onClick={onSendAgain}>
          {isSending ? 'Sending…' : 'Send it again'}
        </button>
        <button type="button" onClick={onStartOver}>
          Use another email
        </button>
      </Words>
    </>
  );
}
