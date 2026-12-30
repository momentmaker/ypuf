import { useRef, useState } from 'react';
import { useNavigate, useParams, useSearchParams } from 'react-router';
import { longDate } from '../../shared/dates.ts';
import { localDate } from '../../shared/format.ts';
import { bookletFor } from '../../shared/lead.ts';
import { dollars } from '../../shared/money.ts';
import { isWrittenNotice, type WrittenNotice } from '../../shared/notices.ts';
import { questionsBehind } from '../../shared/papers/blanks.ts';
import {
  answersFor,
  answersForAll,
  PAPERS,
  problemsWith,
  questionsFor,
  writePaper,
} from '../../shared/papers/index.ts';
import {
  type Answers,
  BLANK,
  PAPER_IDS,
  type Paper,
  type PaperFacts,
  type PaperId,
  type Question,
  type Tip,
} from '../../shared/papers/paper.ts';
import { lastDayOfNotice } from '../../shared/papers/texas-days.ts';
import { isSignable, openPlaces, signersOf } from '../../shared/signing.ts';
import { say, t } from '../../shared/translate.ts';
import { useAccount, useRole } from '../account.tsx';
import { op } from '../api.ts';
import { useAction, useRead } from '../data.ts';
import { answersBefore, keepAnswers } from '../paper-answers.ts';
import { pdfNameFor } from '../save-pdf.ts';
import { AboutSelect } from '../ui/AboutSelect.tsx';
import { ClusterSelect, useChosenCluster } from '../ui/ClusterSelect.tsx';
import { Field, Problem } from '../ui/Field.tsx';
import { Icon } from '../ui/Icon.tsx';
import { NoticeForm } from '../ui/NoticeForm.tsx';
import { PaperSheet } from '../ui/PaperSheet.tsx';
import { SavePdf } from '../ui/SavePdf.tsx';
import { Section } from '../ui/Section.tsx';
import { SendToSign } from '../ui/SendToSign.tsx';
import { Page } from '../ui/Shell.tsx';
import { NotFoundPage } from './Failed.tsx';
import { BeforeTheFirst } from './Papers.tsx';
import './papers.css';

const isPaper = (id: string | undefined): id is PaperId => PAPER_IDS.includes(id as PaperId);

export function PaperPage() {
  const { paperId } = useParams();
  const cluster = useChosenCluster();
  const { data: shelf, error } = useRead('list_papers');
  if (!isPaper(paperId)) return <NotFoundPage />;
  return (
    <Page
      title={PAPERS[paperId].title}
      subtitle={PAPERS[paperId].about}
      back={{ to: '/papers', label: t`Papers` }}
    >
      <Problem error={error} />
      {shelf?.agreedOn === null && <BeforeTheFirst />}
      {shelf && shelf.agreedOn !== null && cluster && <FillIn id={paperId} clusterId={cluster.id} />}
    </Page>
  );
}

const PLACE_PARAMS = ['cluster', 'lease', 'property', 'unit'];

function FillIn({ id, clusterId }: { id: PaperId; clusterId: string }) {
  const [params] = useSearchParams();
  const leaseId = params.get('lease') ?? undefined;
  const propertyId = params.get('property') ?? undefined;
  const unitId = params.get('unit') ?? undefined;
  const today = localDate(new Date());
  const { data, error } = useRead('write_paper', {
    clusterId,
    paper: id,
    leaseId,
    propertyId,
    unitId,
    today,
  });
  const start = sentAlong(params);
  const about = [leaseId ?? unitId ?? propertyId ?? clusterId, ...Object.values(start)].join(' ');
  return (
    <>
      <div className="toolbar no-print papers-about">
        <AboutSelect clusterId={clusterId} today={today} />
        <ClusterSelect value={clusterId} />
      </div>
      <Problem error={error} />
      {data && (
        <Desk
          key={`${id} ${about}`}
          id={id}
          about={about}
          clusterId={clusterId}
          facts={data.facts}
          start={start}
        />
      )}
    </>
  );
}

/** Answers that another page sent along, such as the new rent. */
const sentAlong = (params: URLSearchParams): Answers =>
  Object.fromEntries([...params].filter(([name]) => !PLACE_PARAMS.includes(name)));

interface DeskProps {
  id: PaperId;
  about: string;
  clusterId: string;
  facts: PaperFacts;
  start: Answers;
}

/** Nobody can write on a screen, so everything has to be filled in first. */
function whatIsMissing(id: PaperId, paper: Paper, params: URLSearchParams): string | null {
  const hasPlace = params.has('lease') || (id !== 'renewal' && params.has('property'));
  if (!hasPlace) return t`Pick the tenants above first, so ypuf knows who signs.`;
  const open = openPlaces(paper);
  if (open === 0) return null;
  return open === 1
    ? t`One place on the paper is still empty. Tap it to fill it in.`
    : t`${open} places on the paper are still empty. Tap each one to fill it in.`;
}

function Desk({ id, about, clusterId, facts, start }: DeskProps) {
  const [params] = useSearchParams();
  const { user } = useAccount();
  const { canWrite } = useRole(clusterId);
  const key = `${user.id} ${id} ${about}`;
  const [written, setTyped] = useState<Answers>(() => ({ ...start, ...answersBefore(key) }));
  const [gotOn, setGotOn] = useState<string | null>(null);
  // While the owner notes when they got it, the paper counts from that day, unless they typed another one.
  const typed: Answers = gotOn === null ? written : { receivedOn: gotOn, ...written };
  const sheet = useRef<HTMLElement>(null);
  const form = useRef<HTMLDivElement>(null);
  const paper = writePaper(id, facts, typed);
  const questions = questionsFor(id, facts, typed);
  const type = (questionId: string, answer: string) => {
    const next = { ...written, [questionId]: answer };
    setTyped(next);
    keepAnswers(key, next);
  };
  const goTo = (questionId: string) => {
    const field = form.current?.querySelector<HTMLElement>(
      `[data-question="${questionId}"] :is(input, select, textarea)`,
    );
    field?.scrollIntoView({ block: 'center' });
    field?.focus({ preventScroll: true });
  };
  const ask = (question: Question) => (
    <div key={question.id} data-question={question.id} className={question.type === 'long' ? 'wide' : ''}>
      <Ask
        question={question}
        value={typed[question.id] ?? question.usual}
        onType={(answer) => type(question.id, answer)}
      />
    </div>
  );
  const usual = questions.filter(({ isForAll }) => isForAll);
  return (
    <div className="desk">
      <div className="desk-form no-print" ref={form}>
        <Tips tips={PAPERS[id].tips} />
        <Section title={t`Fill it in`}>
          <p className="hint">{t`Or tap a line on the paper. What you leave empty stays a line to write on, and 0 means none. The paper is in English, whatever language you read this in.`}</p>
          <div className="desk-questions">{questions.filter(({ isForAll }) => !isForAll).map(ask)}</div>
        </Section>
        {usual.length > 0 && (
          <Section title={t`The same every time`}>
            <p className="hint">{t`Answer these once and save them. The next one starts with them, and you can still change it.`}</p>
            <div className="desk-questions">{usual.map(ask)}</div>
            {canWrite && (
              <KeepUsual
                id={id}
                clusterId={clusterId}
                answers={answersForAll(id, facts, typed)}
                saved={facts.saved}
              />
            )}
          </Section>
        )}
      </div>
      <div className="desk-paper">
        <div className="desk-actions no-print">
          <SavePdf paper={paper} name={pdfNameFor(paper.title, answersFor(id, facts, typed).address)} />
          <button type="button" className="button quiet" onClick={() => window.print()}>
            {t`Print`}
          </button>
          <CopyPaper from={sheet} />
        </div>
        {canWrite && isSignable(id) && (
          <SendToSign
            key={signersOf(paper)
              .map(({ name }) => name)
              .join()}
            people={signersOf(paper)}
            tenants={facts.tenants}
            missing={whatIsMissing(id, paper, params)}
            booklet={bookletFor({ paper: id, title: paper.title }, facts)}
            onSend={(emails) => {
              const about = {
                leaseId: params.get('lease') ?? undefined,
                propertyId: params.get('property') ?? undefined,
                unitId: params.get('unit') ?? undefined,
              };
              return op('send_for_signing', { clusterId, paper: id, ...about, answers: typed, emails });
            }}
          />
        )}
        {canWrite && isWrittenNotice(id) && params.has('lease') && (
          <TheyGotIt
            kind={id}
            clusterId={clusterId}
            leaseId={params.get('lease') ?? ''}
            answers={answersFor(id, facts, typed)}
            typed={typed}
            gotOn={gotOn}
            onGotOn={setGotOn}
          />
        )}
        <div role="status" className="no-print">
          {problemsWith(id, facts, typed).map((problem) => (
            <p key={problem} className="problem">
              {problem}
            </p>
          ))}
        </div>
        <p className="desk-notice no-print">{t`A template, and not a substitute for the advice of an attorney. Have a lawyer read it before you use it.`}</p>
        <PaperSheet ref={sheet} paper={paper} behind={questionsBehind(id, facts, typed)} onAsk={goTo} />
      </div>
    </div>
  );
}

interface TheyGotItProps {
  kind: WrittenNotice;
  clusterId: string;
  leaseId: string;
  answers: Answers;
  /** As typed, so that ypuf can say what it can't read. */
  typed: Answers;
  /** Null while nobody notes it. */
  gotOn: string | null;
  onGotOn: (day: string | null) => void;
}

/** What a judge compares with the paper itself. */
function keptWords(kind: WrittenNotice, { owed, days, receivedOn }: Answers, gotOn: string): string {
  const until =
    days && (receivedOn || gotOn) ? longDate(lastDayOfNotice(receivedOn || gotOn, Number(days))) : BLANK;
  return kind === 'pay_or_vacate'
    ? t`ypuf keeps the paper below, word for word. It asks for ${owed ? dollars(owed) : BLANK} by ${until}. If theirs says something else, change it here first.`
    : t`ypuf keeps the paper below, word for word. It gives them until ${until}. If theirs says something else, change it here first.`;
}

/** Once the paper has changed hands, ypuf keeps it word for word with how they got it. */
function TheyGotIt({ kind, clusterId, leaseId, answers, typed, gotOn, onGotOn }: TheyGotItProps) {
  const { user } = useAccount();
  const navigate = useNavigate();
  if (gotOn === null) {
    return (
      <div className="no-print desk-given">
        <button
          type="button"
          className="button quiet"
          onClick={() => onGotOn(answers.receivedOn || localDate(new Date()))}
        >
          {t`They got it`}
        </button>
        <p className="hint">{t`Once they have it, note the day and how. A court asks for both.`}</p>
      </div>
    );
  }
  return (
    <div className="no-print">
      <p className="desk-kept">{keptWords(kind, answers, gotOn)}</p>
      <NoticeForm
        clusterId={clusterId}
        leaseId={leaseId}
        what={{ kind, answers: { ...answers, ...typed } }}
        givenOn={gotOn}
        onGivenOn={onGotOn}
        givenBy={user.name}
        onDone={() => navigate(`/leases/${leaseId}#notices`)}
        onClose={() => onGotOn(null)}
      />
    </div>
  );
}

interface KeepUsualProps {
  id: PaperId;
  clusterId: string;
  answers: Answers;
  saved: Answers;
}

const isSame = (one: Answers, other: Answers): boolean =>
  Object.keys({ ...one, ...other }).every((question) => one[question] === other[question]);

function KeepUsual({ id, clusterId, answers, saved }: KeepUsualProps) {
  const save = useAction((next: Answers) =>
    op('save_usual_answers', { clusterId, paper: id, answers: next }),
  );
  const hasSaved = Object.keys(saved).length > 0;
  const isKept = hasSaved && isSame(answers, saved);
  return (
    <div className="after">
      <div className="form-actions">
        {!isKept && Object.keys(answers).length > 0 && (
          <button
            type="button"
            className="button quiet"
            disabled={save.isBusy}
            onClick={() => save.run(answers)}
          >
            {save.isBusy ? t`Saving…` : t`Save for next time`}
          </button>
        )}
        {hasSaved && (
          <button type="button" className="text-button" disabled={save.isBusy} onClick={() => save.run({})}>
            {t`Forget them`}
          </button>
        )}
      </div>
      <p className="hint" role="status">
        {isKept && t`Saved. The next one starts with these.`}
      </p>
      <Problem error={save.error} />
    </div>
  );
}

function Tips({ tips }: { tips: Tip[] }) {
  return (
    <Section title={t`Good to know first`}>
      <ul className="papers-points">
        {tips.map(({ text, cite, url }) => (
          <li key={text}>
            {text}{' '}
            {cite && (
              <a href={url} target="_blank" rel="noreferrer" className="soft">
                {say(cite)}
              </a>
            )}
          </li>
        ))}
      </ul>
    </Section>
  );
}

interface AskProps {
  question: Question;
  value: string;
  onType: (answer: string) => void;
}

function Ask({ question: { label, hint, type, options }, value, onType }: AskProps) {
  return (
    <Field label={label} {...(hint && { hint })}>
      {(ids) => {
        const shared = {
          ...ids,
          value,
          onChange: (event: { target: { value: string } }) => onType(event.target.value),
        };
        if (type === 'choice') {
          return (
            <select {...shared}>
              {options?.map((option) => (
                <option key={option.id} value={option.id}>
                  {option.label}
                </option>
              ))}
            </select>
          );
        }
        if (type === 'long') return <textarea {...shared} rows={3} />;
        if (type === 'date') return <input {...shared} type="date" />;
        if (type === 'amount') return <input {...shared} className="amount" inputMode="decimal" />;
        if (type === 'number') return <input {...shared} inputMode="numeric" />;
        return <input {...shared} />;
      }}
    </Field>
  );
}

const SHOWN_FOR_MS = 2000;

/** The styles don't go along into another program, so the lines to sign and write on do it by themselves. */
const LINES: [selector: string, style: Partial<CSSStyleDeclaration>][] = [
  ['.paper-facts td, .paper-room span', { borderBottom: '1px solid #999999' }],
  ['.paper-room span', { display: 'block', height: '24px' }],
  ['.paper-table :is(th, td)', { border: '1px solid #999999' }],
  ['.paper-signatures td', { borderTop: '1px solid #000000' }],
  ['.paper-signatures tr', { height: '48px' }],
  ['.paper-signatures', { marginTop: '36px' }],
  ['table', { width: '100%', borderCollapse: 'collapse' }],
  ['.paper-page', { pageBreakBefore: 'always' }],
];

function richText(paper: HTMLElement): string {
  const copy = paper.cloneNode(true) as HTMLElement;
  for (const tap of copy.querySelectorAll('.paper-tap')) tap.replaceWith(...tap.childNodes);
  for (const [selector, style] of LINES) {
    for (const part of copy.querySelectorAll<HTMLElement>(selector)) Object.assign(part.style, style);
  }
  return copy.innerHTML;
}

const ENDS_A_LINE = 'h2, h3, p, li, tr, span';

function plainText(paper: HTMLElement): string {
  return [...paper.querySelectorAll(ENDS_A_LINE)]
    .map((line) => [...line.childNodes].map((part) => part.textContent || '______________').join(' '))
    .join('\n');
}

/** With its headings and tables, for Word or Google Docs, where a lawyer can change it. */
function CopyPaper({ from }: { from: { current: HTMLElement | null } }) {
  const [state, setState] = useState<'ready' | 'copied' | 'failed'>('ready');
  const copy = async () => {
    const paper = from.current;
    if (!paper) return;
    try {
      const as = (type: string, words: string) => ({ [type]: new Blob([words], { type }) });
      await navigator.clipboard.write([
        new ClipboardItem({ ...as('text/html', richText(paper)), ...as('text/plain', plainText(paper)) }),
      ]);
      setState('copied');
      setTimeout(() => setState('ready'), SHOWN_FOR_MS);
    } catch {
      setState('failed');
    }
  };
  return (
    <button type="button" className="text-button copy" onClick={copy} aria-live="polite">
      <Icon name={state === 'copied' ? 'check' : 'copy'} size={18} />
      {state === 'copied'
        ? t`Copied`
        : state === 'failed'
          ? t`Select it and copy`
          : t`Copy for Word or Google Docs`}
    </button>
  );
}
