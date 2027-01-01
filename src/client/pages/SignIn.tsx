import { type FormEvent, useEffect, useRef, useState } from 'react';
import { Link, Navigate, useLocation, useNavigate } from 'react-router';
import { auth, demo } from '../api.ts';
import { forgetEverything, useAction } from '../data.ts';
import { safePath, safeReturn } from '../links.ts';
import { isInstalled } from '../phone.ts';
import { goOn, type Pending, whereTo } from '../signing-in.ts';
import { useSite } from '../site.tsx';
import { Backdrop, Say } from '../street/Backdrop.tsx';
import { Problem } from '../ui/Field.tsx';
import { LanguageSwitch } from '../ui/LanguageSwitch.tsx';
import { Agreement } from '../ui/PolicyLinks.tsx';
import { useDocumentTitle } from '../ui/Shell.tsx';
import { Neighbors } from './Neighbors.tsx';
import './sign-in.css';
import { t } from '../../shared/translate.ts';
import { tx } from '../rich.tsx';

const PENDING_KEY = 'ypuf.signing-in';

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
  useDocumentTitle(t`Open the demo`);
  const open = useAction(async () => {
    const { url } = await demo.open(search.slice(1));
    window.location.assign(safeReturn(url, window.location.href));
  });
  if (!params.has('sig')) return <Navigate to={safePath(params.get('next'))} replace />;
  return (
    <Backdrop className="sign-in">
      <main>
        <Say>
          <h1>{t`Bring your AI in.`}</h1>
          <p>{t`Open the demo first, and it gets made-up rentals of its own to look after for a day.`}</p>
          <button type="button" className="button" disabled={open.isBusy} onClick={() => open.run()}>
            {open.isBusy ? t`Turning on the lights…` : t`Open the demo`}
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
  const [pending, setPending] = useState(() =>
    link ? readPending() : goOn(readPending(), search, Date.now()),
  );
  const isOwnLink = link !== null && link.email === pending?.email;
  useDocumentTitle(t`Sign in`);

  const signIn = useAction(async (email: string, code: string) => {
    const { redirect, url } = await auth.signIn(email, code, pending?.agentRequest ?? null);
    localStorage.removeItem(PENDING_KEY);
    forgetEverything();
    if (redirect) window.location.assign(safeReturn(url, window.location.href));
    else navigate(safePath(pending?.next ?? null), { replace: true });
  });
  const send = useAction(async (email: string) => {
    const { next, agentRequest } = pending ?? whereTo(search);
    await auth.sendCode(email, isInstalled());
    const asked: Pending = { email, next, agentRequest, sentAt: Date.now() };
    localStorage.setItem(PENDING_KEY, JSON.stringify(asked));
    setPending(asked);
  });

  const hasStarted = useRef(false);
  useEffect(() => {
    if (!isOwnLink || hasStarted.current) return;
    hasStarted.current = true;
    void signIn.run(link.email, link.code);
  }, [isOwnLink, link, signIn.run]);

  return (
    <Backdrop className="sign-in">
      <header className="top-bar on-sky">
        <Link to="/" className="name">
          ypuf
        </Link>
        <LanguageSwitch />
      </header>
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
              onSendAgain={() => {
                signIn.clearError();
                void send.run(pending.email);
              }}
              isSending={send.isBusy}
              sendError={send.error}
              onStartOver={() => {
                signIn.clearError();
                localStorage.removeItem(PENDING_KEY);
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
  if (isOwnLink) return <h1>{t`Opening the door…`}</h1>;
  return (
    <>
      <h1>{t`Is this you?`}</h1>
      <p>{tx`This link signs you in as ${email}.`}</p>
      <button type="button" className="button" disabled={isBusy} onClick={onSignIn}>
        {isBusy ? t`Signing in…` : t`Yes, sign me in`}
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
      <h1>{t`Come on in.`}</h1>
      <p>
        {isForAgent
          ? t`Sign in first, then you can connect your AI.`
          : isInstalled()
            ? t`We’ll email you a code, even if you’re new here.`
            : t`We’ll email you a link. New here? Same link.`}
      </p>
      <form onSubmit={submit}>
        <label>
          <span className="unseen">{t`Your email`}</span>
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
          {send.isBusy ? t`Sending…` : isInstalled() ? t`Send the code` : t`Send the link`}
        </button>
      </form>
      <Problem error={send.error} />
      <Agreement by={t`signing in`} />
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
  /** After a wrong code, somebody may change one number at a time, and there are only a few tries. */
  const type = (digits: string) => {
    setCode(digits);
    if (digits.length === CODE_LENGTH && !signIn.isBusy && !signIn.error) void signIn.run(email, digits);
  };
  return (
    <>
      <h1>{t`Check your email.`}</h1>
      <p>
        {isInstalled()
          ? tx`We sent a code to ${email}. Type it here.`
          : tx`We sent a link to ${email}. Tap it, or type the code from the email.`}
      </p>
      <form onSubmit={submit}>
        <label>
          <span className="unseen">{t`Code from the email`}</span>
          <input
            className="input code"
            name="code"
            inputMode="numeric"
            autoComplete="one-time-code"
            pattern="[0-9]{6}"
            title={t`The 6 numbers in the email`}
            maxLength={CODE_LENGTH}
            placeholder="000000"
            required
            value={code}
            onChange={(event) => type(event.target.value.replace(/\D/g, ''))}
          />
        </label>
        <button type="submit" className="button" disabled={signIn.isBusy}>
          {signIn.isBusy ? t`Signing in…` : t`Sign in`}
        </button>
      </form>
      <Problem error={signIn.error ?? sendError} />
      <p>
        <button type="button" disabled={isSending} onClick={onSendAgain}>
          {isSending ? t`Sending…` : t`Send it again`}
        </button>
        <button type="button" onClick={onStartOver}>{t`Use another email`}</button>
      </p>
    </>
  );
}
