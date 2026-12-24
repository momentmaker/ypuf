import { useCallback, useEffect, useRef, useState } from 'react';
import { Link, useLocation, useNavigate } from 'react-router';
import { DEMO_ASKS, type DemoAnswer, type DemoAskId } from '../../shared/demo.ts';
import { demo } from '../api.ts';
import { useAction } from '../data.ts';
import { Problem } from '../ui/Field.tsx';
import { Icon, LitWindow } from '../ui/Icon.tsx';
import { useMatches } from '../ui/useMatches.ts';
import { startDemo } from './open.ts';
import { isAsk, suggestionsFor } from './suggestions.ts';
import './demo-ai.css';
import { say, sayLines, t } from '../../shared/translate.ts';
import { tx } from '../rich.tsx';

/** Wide enough for the page and the AI side by side. The same width is in demo-ai.css. */
const SIDE_BY_SIDE = '(min-width: 1440px)';
const STILL = '(prefers-reduced-motion: reduce)';
const STEP_MS = 650;
const SUGGESTIONS = 4;
/** Leaves room for the talk on a small screen. */
const FEWER_SUGGESTIONS = 2;

interface Turn {
  ask: DemoAskId;
  answer: DemoAnswer | null;
}

const wait = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

/** The AI that works on the visitor's made-up rentals, next to every page. */
export function DemoAi() {
  const { pathname, search } = useLocation();
  const navigate = useNavigate();
  const isSideBySide = useMatches(SIDE_BY_SIDE);
  const isStill = useMatches(STILL);
  const [isOpen, setOpen] = useState(isSideBySide);
  const [turns, setTurns] = useState<Turn[]>([]);
  const [stepsShown, setStepsShown] = useState(0);
  const pill = useRef<HTMLButtonElement>(null);
  const panel = useRef<HTMLElement>(null);
  const talk = useRef<HTMLDivElement>(null);

  const asking = useAction(async (ask: DemoAskId) => {
    setTurns((all) => [...all, { ask, answer: null }]);
    setStepsShown(0);
    try {
      const answer = await demo.ask(ask);
      setTurns((all) => [...all.slice(0, -1), { ask, answer }]);
      for (let shown = 1; shown <= answer.steps.length; shown++) {
        if (!isStill) await wait(STEP_MS);
        setStepsShown(shown);
      }
      if (!isStill) await wait(STEP_MS);
      setStepsShown(Number.POSITIVE_INFINITY);
    } catch (error) {
      setTurns((all) => all.slice(0, -1));
      throw error;
    }
  });
  const startingOver = useAction(async () => {
    await startDemo();
    setTurns([]);
    navigate('/');
  });

  const wanted = new URLSearchParams(search).get('ask');
  const hasStarted = useRef<string | null>(null);
  const { run } = asking;
  useEffect(() => {
    if (hasStarted.current === wanted) return;
    hasStarted.current = wanted;
    if (!isAsk(wanted)) return;
    setOpen(true);
    void run(wanted);
    navigate(pathname, { replace: true });
  }, [wanted, run, navigate, pathname]);

  useEffect(() => {
    talk.current?.scrollTo({ top: talk.current.scrollHeight, behavior: isStill ? 'auto' : 'smooth' });
  }, [turns, stepsShown, isOpen, isStill]);

  const open = () => {
    setOpen(true);
    requestAnimationFrame(() => panel.current?.focus());
  };
  const close = useCallback(() => {
    setOpen(false);
    requestAnimationFrame(() => pill.current?.focus());
  }, []);
  useEffect(() => {
    if (!isOpen || isSideBySide) return;
    const onKey = (event: KeyboardEvent) => {
      if (event.key === 'Escape' && !document.querySelector('dialog[open]')) close();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [isOpen, isSideBySide, close]);

  if (!isOpen) {
    return (
      <button type="button" className="demo-pill" ref={pill} onClick={open}>
        <LitWindow />
        {t`Ask your AI`}
      </button>
    );
  }
  const putAway = isSideBySide ? undefined : () => setOpen(false);
  return (
    <aside className="demo-ai" aria-label={t`The demo’s AI`} ref={panel} tabIndex={-1}>
      <header>
        <h2>{t`Your AI`}</h2>
        <button type="button" className="demo-close" onClick={close}>
          <Icon name="close" />
          <span className="unseen">{t`Put it away`}</span>
        </button>
      </header>
      <div className="demo-talk" ref={talk} aria-live="polite">
        <p>{t`Hi. I follow a script here, but what I do is real, so watch the page change. The rentals are made up, nothing gets sent to anyone, and it’s all gone in a day.`}</p>
        {turns.map((turn, i) => (
          <Exchange
            key={i}
            turn={turn}
            stepsShown={i === turns.length - 1 ? stepsShown : Number.POSITIVE_INFINITY}
            onGo={putAway}
          />
        ))}
        <Problem error={asking.error ?? startingOver.error} />
      </div>
      <Suggestions
        asks={suggestionsFor(
          pathname,
          turns.map(({ ask }) => ask),
        )}
        most={isSideBySide || turns.length === 0 ? SUGGESTIONS : FEWER_SUGGESTIONS}
        isBusy={asking.isBusy || startingOver.isBusy}
        onAsk={asking.run}
      />
      <footer>
        <Link to="/settings" onClick={putAway}>{t`Use your own AI`}</Link>
        <button
          type="button"
          disabled={asking.isBusy || startingOver.isBusy}
          onClick={() => startingOver.run()}
        >
          {startingOver.isBusy ? t`Starting over…` : t`Start over`}
        </button>
        <Link to="/welcome">{t`About ypuf`}</Link>
      </footer>
    </aside>
  );
}

interface ExchangeProps {
  turn: Turn;
  stepsShown: number;
  onGo: (() => void) | undefined;
}

function Exchange({ turn: { ask, answer }, stepsShown, onGo }: ExchangeProps) {
  const isDone = answer !== null && stepsShown > answer.steps.length;
  return (
    <>
      <p className="demo-said">{DEMO_ASKS[ask]}</p>
      <ul className="demo-steps">
        {answer?.steps.slice(0, stepsShown).map(({ tool, words }, i) => (
          <li key={i} title={tool}>
            <Icon name="check" size={18} />
            {say(words)}
          </li>
        ))}
        {!isDone && (
          <li className="demo-working">
            <LitWindow />
            {t`Working on it…`}
          </li>
        )}
      </ul>
      {isDone && (
        <>
          <Lines text={sayLines(answer.says)} />
          {answer.next && (
            <p>
              <Link
                to={answer.next.to}
                className={answer.isWaiting ? 'button' : 'text-button'}
                onClick={onGo}
              >
                {say(answer.next.label)}
              </Link>
            </p>
          )}
        </>
      )}
    </>
  );
}

const POINT = '• ';

function Lines({ text }: { text: string }) {
  return text.split('\n').map((line) => (
    <p key={line} className={line.startsWith(POINT) ? 'demo-point' : undefined}>
      {line}
    </p>
  ));
}

interface SuggestionsProps {
  asks: DemoAskId[];
  /** How many to show before the visitor asks for more. */
  most: number;
  isBusy: boolean;
  onAsk: (ask: DemoAskId) => void;
}

function Suggestions({ asks, most, isBusy, onAsk }: SuggestionsProps) {
  const [showsAll, setShowsAll] = useState(false);
  if (asks.length === 0) {
    return (
      <p className="demo-asks">{t`That’s everything I know by heart. Start over to see it again, or connect your own AI and ask it anything.`}</p>
    );
  }
  const choose = (ask: DemoAskId) => {
    setShowsAll(false);
    onAsk(ask);
  };
  const shown = showsAll ? asks : asks.slice(0, most);
  return (
    <div className="demo-asks">
      <h3>{t`Try one of these`}</h3>
      <ul>
        {shown.map((ask) => (
          <li key={ask}>
            <button type="button" disabled={isBusy} onClick={() => choose(ask)}>
              {DEMO_ASKS[ask]}
            </button>
          </li>
        ))}
      </ul>
      {shown.length < asks.length && (
        <button type="button" className="text-button" onClick={() => setShowsAll(true)}>
          {tx`${asks.length - shown.length} more`}
        </button>
      )}
    </div>
  );
}
