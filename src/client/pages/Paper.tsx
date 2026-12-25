import { useRef, useState } from 'react';
import { useParams, useSearchParams } from 'react-router';
import { placeWords } from '../../shared/buildings.ts';
import { localDate } from '../../shared/format.ts';
import { firstNamesOf } from '../../shared/letters.ts';
import { answersFor, PAPERS, writePaper } from '../../shared/papers/index.ts';
import {
  type Answers,
  PAPER_IDS,
  type PaperFacts,
  type PaperId,
  type Question,
  type Tip,
} from '../../shared/papers/paper.ts';
import { say, t } from '../../shared/translate.ts';
import { useRead } from '../data.ts';
import { nameOf, useHomes } from '../properties.ts';
import { ClusterSelect, useChosenCluster } from '../ui/ClusterSelect.tsx';
import { Field, Problem } from '../ui/Field.tsx';
import { Icon } from '../ui/Icon.tsx';
import { PaperSheet } from '../ui/PaperSheet.tsx';
import { Section } from '../ui/Section.tsx';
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

const PLACE_PARAMS = ['lease', 'property'];

function FillIn({ id, clusterId }: { id: PaperId; clusterId: string }) {
  const [params] = useSearchParams();
  const leaseId = params.get('lease') ?? undefined;
  const propertyId = params.get('property') ?? undefined;
  const today = localDate(new Date());
  const { data, error } = useRead('write_paper', { clusterId, paper: id, leaseId, propertyId, today });
  const about = params.toString();
  return (
    <>
      <div className="toolbar no-print papers-about">
        <AboutSelect clusterId={clusterId} today={today} />
        <ClusterSelect value={clusterId} />
      </div>
      <Problem error={error} />
      {data && (
        <Desk key={`${id} ${about}`} id={id} about={about} facts={data.facts} start={sentAlong(params)} />
      )}
    </>
  );
}

/** Answers that another page sent along, such as the new rent. */
const sentAlong = (params: URLSearchParams): Answers =>
  Object.fromEntries([...params].filter(([name]) => !PLACE_PARAMS.includes(name)));

/** Which lease or rental it's about. */
function AboutSelect({ clusterId, today }: { clusterId: string; today: string }) {
  const [params, setParams] = useSearchParams();
  const { data: leases } = useRead('list_leases', { clusterId, today });
  const { homes } = useHomes();
  const places = homes?.filter((home) => home.clusterId === clusterId) ?? [];
  const value = params.get('lease') ?? params.get('property') ?? '';
  const choose = (chosen: string) => {
    const next = new URLSearchParams(params);
    for (const name of PLACE_PARAMS) next.delete(name);
    if (leases?.some((lease) => lease.id === chosen)) next.set('lease', chosen);
    else if (chosen !== '') next.set('property', chosen);
    setParams(next, { replace: true });
  };
  return (
    <select
      className="input"
      aria-label={t`Who and where`}
      value={value}
      onChange={(event) => choose(event.target.value)}
    >
      <option value="">{t`An empty form`}</option>
      {leases && leases.length > 0 && (
        <optgroup label={t`Tenants`}>
          {leases.map((lease) => (
            <option key={lease.id} value={lease.id}>
              {`${firstNamesOf(lease.tenants)}, ${placeWords(lease.place)}`}
            </option>
          ))}
        </optgroup>
      )}
      {places.length > 0 && (
        <optgroup label={t`Rentals`}>
          {places.map((home) => (
            <option key={home.id} value={home.id}>
              {nameOf(home)}
            </option>
          ))}
        </optgroup>
      )}
    </select>
  );
}

const storageKey = (id: PaperId, about: string) => `paper ${id} ${about}`;

/** What was typed stays in this tab, so that a reload or a look at another page doesn't lose it. */
function typedBefore(key: string): Answers {
  try {
    return JSON.parse(sessionStorage.getItem(key) ?? '{}') as Answers;
  } catch {
    return {};
  }
}

interface DeskProps {
  id: PaperId;
  about: string;
  facts: PaperFacts;
  start: Answers;
}

function Desk({ id, about, facts, start }: DeskProps) {
  const key = storageKey(id, about);
  const [typed, setTyped] = useState<Answers>(() => ({ ...start, ...typedBefore(key) }));
  const sheet = useRef<HTMLElement>(null);
  const { questions, problems, tips } = PAPERS[id];
  const type = (questionId: string, answer: string) => {
    const next = { ...typed, [questionId]: answer };
    setTyped(next);
    sessionStorage.setItem(key, JSON.stringify(next));
  };
  const found = problems?.(answersFor(id, facts, typed), facts) ?? [];
  return (
    <div className="desk">
      <div className="desk-form no-print">
        <Tips tips={tips} />
        <Section title={t`Fill it in`}>
          <p className="hint">{t`What you leave empty becomes a line to write on. The paper is in English, whatever language you read this in.`}</p>
          <div className="desk-questions">
            {questions(facts).map((question) => (
              <Ask
                key={question.id}
                question={question}
                value={typed[question.id] ?? question.usual}
                onType={(answer) => type(question.id, answer)}
              />
            ))}
          </div>
        </Section>
      </div>
      <div className="desk-paper">
        <div className="desk-actions no-print">
          <button type="button" className="button" onClick={() => window.print()}>
            {t`Print or save as PDF`}
          </button>
          <CopyPaper from={sheet} />
        </div>
        <div role="status" className="no-print">
          {found.map((problem) => (
            <p key={problem} className="problem">
              {problem}
            </p>
          ))}
        </div>
        <p className="hint no-print">{t`A template, and not a substitute for the advice of an attorney. Have a lawyer read it before you use it.`}</p>
        <PaperSheet ref={sheet} paper={writePaper(id, facts, typed)} />
      </div>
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
    <Field label={label} {...(hint && { hint })} className={type === 'long' ? 'wide' : ''}>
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

const ENDS_A_LINE = 'h2, h3, p, li, tr, span';

function plainText(paper: HTMLElement): string {
  return [...paper.querySelectorAll(ENDS_A_LINE)]
    .map((line) => [...line.childNodes].map((part) => part.textContent).join(' '))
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
        new ClipboardItem({ ...as('text/html', paper.innerHTML), ...as('text/plain', plainText(paper)) }),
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
