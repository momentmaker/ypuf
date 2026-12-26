import { type ReactNode, useEffect, useRef, useState } from 'react';
import { Link } from 'react-router';
import { daysAfter } from '../../shared/dates.ts';
import { longDay } from '../../shared/format.ts';
import { type Home, MAILBOX_KEY, needKey } from '../../shared/home.ts';
import { needPath, needWords } from '../../shared/need-words.ts';
import { mailWords, questionWords } from '../../shared/question-words.ts';
import type { AskedAt, Question } from '../../shared/questions.ts';
import { roleAllows } from '../../shared/roles.ts';
import { plural, t } from '../../shared/translate.ts';
import { putOffTo } from '../../shared/when.ts';
import { type ApiError, op } from '../api.ts';
import { type Action, useAction } from '../data.ts';
import { forEachOf, takeBackEach } from '../many.ts';
import { nameOf } from '../properties.ts';
import { Problem } from '../ui/Field.tsx';
import { type Finished, NeedAction } from '../ui/NeedAction.tsx';
import { Sheet } from '../ui/Sheet.tsx';
import './ask.css';

interface AskProps {
  today: string;
  onFinish: (finished: Finished) => void;
}

interface FrameProps extends AskProps {
  /** Moves it to the end of the line. Null when nothing else is in it. */
  onLater: (() => void) | null;
  /** After an answer, the next question takes the focus, because the button that had it is gone. */
  takesFocus: boolean;
  title: string;
  about: string;
  draft?: { to: string; words: string } | null;
  /** What "Tomorrow" puts off. */
  keys: string[];
  /** Null when it can only wait until later today. */
  until: string | null;
  /** Why another answer than "Tomorrow" failed. */
  error?: ApiError | null;
  onTry?: () => void;
  children: ReactNode;
}

/** One thing on the ground below the street, with its answer ready. */
function Frame({
  title,
  about,
  draft,
  keys,
  until,
  today,
  takesFocus,
  onLater,
  onFinish,
  error = null,
  onTry,
  children,
}: FrameProps) {
  const heading = useRef<HTMLHeadingElement>(null);
  useEffect(() => {
    if (takesFocus) heading.current?.focus({ preventScroll: true });
  }, [takesFocus]);
  const isTomorrow = until === daysAfter(today, 1);
  const putOff = useAction(async (day: string) => {
    await op('put_off_needs', { needs: keys, until: day });
    onFinish({
      words: isTomorrow ? t`Put off until tomorrow` : t`Put off until ${longDay(day, today)}`,
      undo: () => op('put_off_needs', { needs: keys, until: null }),
    });
  });
  const forgetErrors = () => {
    putOff.clearError();
    onTry?.();
  };
  return (
    <section className="ask">
      <div className="ask-words">
        <h2 ref={heading} tabIndex={-1}>
          {title}
        </h2>
        <p title={about}>{about}</p>
        <Problem error={putOff.error ?? error} />
        <div className="ask-do" onClickCapture={forgetErrors}>
          {children}
          {until && (
            <button
              type="button"
              className="text-button"
              disabled={putOff.isBusy}
              onClick={() => putOff.run(until)}
            >
              {isTomorrow ? t`Tomorrow` : t`In a week`}
            </button>
          )}
          {!until && onLater && (
            <button type="button" className="text-button" onClick={onLater}>{t`Later today`}</button>
          )}
        </div>
      </div>
      {draft && (
        <figure className="ask-draft">
          <figcaption>{t`To ${draft.to}`}</figcaption>
          {/* What goes to a tenant is always in English. */}
          <blockquote lang="en">{draft.words}</blockquote>
        </figure>
      )}
    </section>
  );
}

type LineProps = Pick<FrameProps, 'takesFocus' | 'onLater'>;

export function Ask({ question, ...props }: AskProps & LineProps & { question: Question }) {
  const { today, onFinish } = props;
  const words = questionWords(question, today);
  const [first] = question;
  // Here and not in the list, because the reason it failed has to stay when only one bill is left.
  const payAll = useAction(async () => {
    const expenses = new Map<string, string>();
    const pay = async ({ need }: AskedAt) => {
      const { expenseId } = await op<{ expenseId: string }>('pay_bill', { billId: need.id, paidOn: today });
      expenses.set(need.id, expenseId);
    };
    await forEachOf(question, pay, (paid) => {
      if (paid.length === 0) return;
      onFinish({
        words: t`${plural(paid.length, 'bill')} paid`,
        undo: takeBackEach([...expenses.values()], (expenseId) => op('delete_expense', { expenseId })),
      });
    });
  });
  return (
    <Frame
      {...props}
      {...words}
      keys={question.map(({ need }) => needKey(need))}
      until={putOffTo(first.need, today)}
      error={payAll.error}
      onTry={payAll.clearError}
    >
      {question.length > 1 ? (
        <Several question={question} title={words.title} payAll={payAll} today={today} onFinish={onFinish} />
      ) : (
        <One one={first} today={today} onFinish={onFinish} />
      )}
    </Frame>
  );
}

function One({ one: { need, home }, today, onFinish }: AskProps & { one: AskedAt }) {
  if (!roleAllows(home.role, 'manager')) {
    return <Link className="do" to={needPath(need, home.id)}>{t`See it`}</Link>;
  }
  return (
    <NeedAction
      need={need}
      clusterId={home.clusterId}
      propertyId={home.id}
      today={today}
      isAsked
      onFinish={onFinish}
    />
  );
}

interface SeveralProps extends AskProps {
  question: Question;
  title: string;
  payAll: Action<[]>;
}

/** Bills with their amounts get one answer. Everything else opens as a list, to go through one by one. */
function Several({ question, title, payAll, today, onFinish }: SeveralProps) {
  const [isOpen, setOpen] = useState(false);
  const canPay = question.every(
    ({ need, home }) => need.kind === 'bill' && need.amount !== null && roleAllows(home.role, 'manager'),
  );
  const isOneHome = new Set(question.map(({ home }) => home.id)).size === 1;
  return (
    <>
      {canPay && (
        <button type="button" className="do" disabled={payAll.isBusy} onClick={() => payAll.run()}>
          {payAll.isBusy ? t`Saving…` : t`Mark all as paid`}
        </button>
      )}
      <button type="button" className={canPay ? 'text-button' : 'do'} onClick={() => setOpen(true)}>
        {canPay ? t`One by one` : t`Go through them`}
      </button>
      <Sheet title={title.replace(/[.。]$/, '')} isOpen={isOpen} onClose={() => setOpen(false)}>
        <ul className="rows ask-list">
          {question.map(({ need, home }) => {
            const { what, amount, when } = needWords(need, today);
            // The title says already what the same bill is, or which home people want.
            const [name, ...about] =
              need.kind === 'bill'
                ? [nameOf(home), when]
                : isOneHome
                  ? [what, when]
                  : [what, nameOf(home), when];
            return (
              <li className="row" key={need.id}>
                <span className="grow">
                  <span className="name">{name}</span>
                  <span className="soft">{about.filter(Boolean).join(', ')}</span>
                </span>
                {amount && <span className="number">{amount}</span>}
                <span className="row-actions">
                  <One one={{ need, home }} today={today} onFinish={onFinish} />
                </span>
              </li>
            );
          })}
        </ul>
      </Sheet>
    </>
  );
}

/** What is in the mailbox, after everything at the houses. */
export function AskAboutMail({ mailbox, ...props }: AskProps & LineProps & { mailbox: Home['mailbox'] }) {
  return (
    <Frame {...props} {...mailWords(mailbox)} keys={[MAILBOX_KEY]} until={daysAfter(props.today, 1)}>
      <Link className="do" to="/mailbox">{t`Open the mailbox`}</Link>
    </Frame>
  );
}
