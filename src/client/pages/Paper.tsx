import { useRef, useState } from 'react';
import { useParams, useSearchParams } from 'react-router';
import { placeWords, unitWords } from '../../shared/buildings.ts';
import { localDate } from '../../shared/format.ts';
import { firstNamesOf } from '../../shared/letters.ts';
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
  PAPER_IDS,
  type Paper,
  type PaperFacts,
  type PaperId,
  type Question,
  type Tip,
} from '../../shared/papers/paper.ts';
import type { Property } from '../../shared/records.ts';
import { isSignable, signersOf } from '../../shared/signing.ts';
import { say, t } from '../../shared/translate.ts';
import { useAccount, useRole } from '../account.tsx';
import { ApiError, op } from '../api.ts';
import { useAction, useRead } from '../data.ts';
import { answersBefore, keepAnswers } from '../paper-answers.ts';
import { nameOf } from '../properties.ts';
import { ClusterSelect, useChosenCluster } from '../ui/ClusterSelect.tsx';
import { Field, Problem } from '../ui/Field.tsx';
import { Icon } from '../ui/Icon.tsx';
import { PaperSheet } from '../ui/PaperSheet.tsx';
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
    <Page title={PAPERS[paperId].title} back={{ to: '/papers', label: t`Papers` }}>
      <Problem error={error} />
      {shelf?.agreedOn === null && <BeforeTheFirst />}
      {shelf && shelf.agreedOn !== null && cluster && <FillIn id={paperId} clusterId={cluster.id} />}
    </Page>
  );
}

const MS_PER_MINUTE = 60_000;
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

interface Choice {
  label: string;
  about: Record<string, string>;
}

/** Each unit of a building is a rental of its own. */
const rentalsAt = (property: Property): Choice[] =>
  property.units.length === 0
    ? [{ label: nameOf(property), about: { property: property.id } }]
    : property.units.map((unit) => ({
        label: `${nameOf(property)}, ${unitWords(unit.name)}`,
        about: { property: property.id, unit: unit.id },
      }));

const choiceId = (about: Record<string, string>): string => about.lease ?? about.unit ?? about.property ?? '';

/** Which lease or rental it's about. */
function AboutSelect({ clusterId, today }: { clusterId: string; today: string }) {
  const [params, setParams] = useSearchParams();
  const { data: leases } = useRead('list_leases', { clusterId, today });
  const { data: properties } = useRead('list_properties', { clusterId });
  const tenants = leases?.map(
    (lease): Choice => ({
      label: `${firstNamesOf(lease.tenants)}, ${placeWords(lease.place)}`,
      about: { lease: lease.id },
    }),
  );
  const groups = [
    { label: t`Tenants`, choices: tenants ?? [] },
    { label: t`Rentals`, choices: properties?.flatMap(rentalsAt) ?? [] },
  ].filter(({ choices }) => choices.length > 0);
  // What another page sent along was about the lease it came from, so it doesn't go to the next one.
  const choose = (value: string) => {
    const chosen = groups.flatMap(({ choices }) => choices).find(({ about }) => choiceId(about) === value);
    setParams({ cluster: clusterId, ...chosen?.about }, { replace: true });
  };
  return (
    <select
      className="input"
      aria-label={t`Who and where`}
      value={choiceId(Object.fromEntries(params))}
      onChange={(event) => choose(event.target.value)}
    >
      <option value="">{t`An empty form`}</option>
      {groups.map(({ label, choices }) => (
        <optgroup key={label} label={label}>
          {choices.map(({ label: words, about }) => (
            <option key={choiceId(about)} value={choiceId(about)}>
              {words}
            </option>
          ))}
        </optgroup>
      ))}
    </select>
  );
}

interface DeskProps {
  id: PaperId;
  about: string;
  clusterId: string;
  facts: PaperFacts;
  start: Answers;
}

function Desk({ id, about, clusterId, facts, start }: DeskProps) {
  const { user } = useAccount();
  const { canWrite } = useRole(clusterId);
  const key = `${user.id} ${id} ${about}`;
  const [typed, setTyped] = useState<Answers>(() => ({ ...start, ...answersBefore(key) }));
  const sheet = useRef<HTMLElement>(null);
  const form = useRef<HTMLDivElement>(null);
  const paper = writePaper(id, facts, typed);
  const questions = questionsFor(id, facts, typed);
  const type = (questionId: string, answer: string) => {
    const next = { ...typed, [questionId]: answer };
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
          <SavePdf paper={paper} name={fileNameOf(paper, answersFor(id, facts, typed).address)} />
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
            id={id}
            clusterId={clusterId}
            paper={paper}
            answers={typed}
            tenants={facts.tenants}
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

/** Such as "Residential lease, 2210 Oakline Ave.pdf". */
function fileNameOf({ title }: Paper, address: string | undefined): string {
  const street = address?.split(',')[0]?.trim();
  return `${[title, street]
    .filter(Boolean)
    .join(', ')
    .replace(/[\\/:*?"<>|]/g, '-')}.pdf`;
}

async function readFont(path: string): Promise<ArrayBuffer> {
  const response = await fetch(path);
  if (!response.ok) throw new Error(`${path} answered ${response.status}`);
  return response.arrayBuffer();
}

function saveFile(file: File): void {
  const url = URL.createObjectURL(file);
  const link = document.createElement('a');
  link.href = url;
  link.download = file.name;
  link.click();
  setTimeout(() => URL.revokeObjectURL(url), MS_PER_MINUTE);
}

/** ypuf draws it, because a browser that prints to a PDF adds the date and the address of the page. */
function SavePdf({ paper, name }: { paper: Paper; name: string }) {
  const save = useAction(async () => {
    const { LettersMissing, PAPER_FONT_PATHS, paperPdf } = await import('../../shared/papers/pdf.ts');
    const [regular, bold, title] = await Promise.all([
      readFont(PAPER_FONT_PATHS.regular),
      readFont(PAPER_FONT_PATHS.bold),
      readFont(PAPER_FONT_PATHS.title),
    ]);
    try {
      const bytes = await paperPdf(paper, { regular, bold, title });
      saveFile(new File([bytes as BlobPart], name, { type: 'application/pdf' }));
    } catch (error) {
      if (!(error instanceof LettersMissing)) throw error;
      throw new ApiError(
        'invalid_input',
        t`The PDF can’t show these letters yet: ${error.letters}. Print it instead.`,
      );
    }
  });
  return (
    <>
      <button type="button" className="button" disabled={save.isBusy} onClick={() => save.run()}>
        {save.isBusy ? t`One moment…` : t`Save as PDF`}
      </button>
      <Problem error={save.error} />
    </>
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
