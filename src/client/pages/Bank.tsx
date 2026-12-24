import { useState } from 'react';
import { useSearchParams } from 'react-router';
import { placeWords } from '../../shared/buildings.ts';
import { CATEGORIES } from '../../shared/categories.ts';
import { dayName, localDate } from '../../shared/format.ts';
import { dollars, toCents } from '../../shared/money.ts';
import type { BankLineRecord, Cluster } from '../../shared/records.ts';
import { plural, t } from '../../shared/translate.ts';
import { useWritableClusters } from '../account.tsx';
import { ApiError, op } from '../api.ts';
import { type Answer, decisionFor, NO_ANSWER, suggestedAnswer } from '../bank.ts';
import { useAction, useRead } from '../data.ts';
import { SHARED } from '../draft.ts';
import { usePropertyNames } from '../properties.ts';
import { namesOf } from '../rent.ts';
import { tx } from '../rich.tsx';
import { readStatement } from '../statement.ts';
import { SayToAi } from '../ui/CopyText.tsx';
import { CategorySelect, NameInput } from '../ui/ExpenseInputs.tsx';
import { Problem } from '../ui/Field.tsx';
import { FilePicker } from '../ui/FilePicker.tsx';
import { Section } from '../ui/Section.tsx';
import { Page } from '../ui/Shell.tsx';

const RENT = { to: '/rent', label: t`Rent` };
/** The most the server takes at once. */
const LINES_AT_ONCE = 1000;
const ANSWERS_AT_ONCE = 200;

const REQUEST = t`Look at the open bank lines in ypuf. Settle the ones ypuf is sure about. For the rest, tell me what you think each one is and why, and ask me before you settle it.`;

export function BankPage() {
  const clusters = useWritableClusters();
  const [params] = useSearchParams();
  const cluster = clusters.find(({ id }) => id === params.get('cluster')) ?? clusters[0];
  if (!cluster) {
    return (
      <Page title={t`From your bank`} back={RENT}>
        <p>{t`You can see these rentals, but not change them.`}</p>
      </Page>
    );
  }
  return <Bank key={cluster.id} cluster={cluster} />;
}

interface Imported {
  added: number;
  alreadyHere: number;
  skipped: number;
}

async function importStatements(clusterId: string, files: File[]): Promise<Imported> {
  const total: Imported = { added: 0, alreadyHere: 0, skipped: 0 };
  for (const file of files) {
    const statement = readStatement(await file.text());
    if (!statement || statement.lines.length === 0) {
      throw new ApiError(
        'invalid_input',
        t`Can’t read “${file.name}”. Download it from your bank as a CSV file, with a date, a description, and an amount.`,
      );
    }
    total.skipped += statement.skipped;
    for (let at = 0; at < statement.lines.length; at += LINES_AT_ONCE) {
      const lines = statement.lines.slice(at, at + LINES_AT_ONCE);
      const { added, alreadyHere } = await op<Omit<Imported, 'skipped'>>('import_bank_lines', {
        clusterId,
        lines,
      });
      total.added += added;
      total.alreadyHere += alreadyHere;
    }
  }
  return total;
}

function importedWords({ added, alreadyHere, skipped }: Imported): string {
  return [
    t`Added ${plural(added, 'line')}.`,
    alreadyHere > 0 && alreadyHere === 1 ? t`1 was already here.` : t`${alreadyHere} were already here.`,
    skipped > 0 && t`Couldn’t read ${plural(skipped, 'row')}.`,
  ]
    .filter(Boolean)
    .join(' ');
}

function Bank({ cluster: { id: clusterId } }: { cluster: Cluster }) {
  const today = localDate(new Date());
  const { data, error } = useRead('list_bank_lines', { clusterId, today });
  const [answers, setAnswers] = useState<Record<string, Answer>>({});
  const [words, setWords] = useState('');
  const bring = useAction(async (files: File[]) =>
    setWords(importedWords(await importStatements(clusterId, files))),
  );
  const answerTo = (line: BankLineRecord): Answer =>
    answers[line.id] ?? (line.suggestion?.isSure ? suggestedAnswer(line) : null) ?? NO_ANSWER;
  const decisions = (data?.lines ?? []).flatMap((line) => decisionFor(line.id, answerTo(line)) ?? []);
  const settle = useAction(async () => {
    const now = decisions.slice(0, ANSWERS_AT_ONCE);
    await op('settle_bank_lines', { clusterId, decisions: now });
    setAnswers({});
    setWords(t`${plural(now.length, 'line')} done.`);
  });
  const known = data?.lines.filter(({ suggestion }) => suggestion?.isSure) ?? [];
  const others = data?.lines.filter(({ suggestion }) => !suggestion?.isSure) ?? [];
  const group = (title: string, lines: BankLineRecord[]) =>
    lines.length > 0 && (
      <Section title={title}>
        <ul className="rows bank-lines">
          {lines.map((line) => (
            <BankLine
              key={line.id}
              clusterId={clusterId}
              line={line}
              today={today}
              answer={answerTo(line)}
              onAnswer={(answer) => setAnswers((all) => ({ ...all, [line.id]: answer }))}
            />
          ))}
        </ul>
      </Section>
    );
  return (
    <Page title={t`From your bank`} back={RENT}>
      <div className="toolbar">
        <FilePicker
          className={data?.open === 0 ? 'button' : 'button quiet'}
          accept=".csv,text/csv"
          isMultiple
          isBusy={bring.isBusy}
          onPick={bring.run}
        >{t`Add a statement`}</FilePicker>
        <p className="soft">{t`Sign in to your bank, download a CSV file, and choose it here. The same line never counts twice.`}</p>
      </div>
      <p className="status" role="status">
        {words}
      </p>
      <Problem error={bring.error ?? error} />
      {data?.open === 0 && <p className="nothing">{t`Every line is taken care of.`}</p>}
      {group(t`These look right`, known)}
      {group(t`What are these?`, others)}
      {data && data.open > data.lines.length && (
        <p className="nothing">{tx`Showing the newest ${data.lines.length} of ${data.open}. The rest come up as you go.`}</p>
      )}
      {data && data.open > 0 && (
        <div className="save-bar">
          <button
            type="button"
            className="button"
            disabled={settle.isBusy || decisions.length === 0}
            onClick={() => settle.run()}
          >
            {settle.isBusy
              ? t`Saving…`
              : decisions.length === 0
                ? t`Choose what they are`
                : t`Save ${plural(Math.min(decisions.length, ANSWERS_AT_ONCE), 'line')}`}
          </button>
          <Problem error={settle.error} />
        </div>
      )}
      {data && data.open > 0 && (
        <div className="after-list">
          <SayToAi text={REQUEST}>{t`Or let your AI go through them:`}</SayToAi>
        </div>
      )}
      <Handled clusterId={clusterId} today={today} />
    </Page>
  );
}

interface BankLineProps {
  clusterId: string;
  line: BankLineRecord;
  today: string;
  answer: Answer;
  onAnswer: (answer: Answer) => void;
}

function BankLine({ clusterId, line, today, answer, onAnswer }: BankLineProps) {
  const { data: leases } = useRead('list_leases', { clusterId, today });
  const { data: bills } = useRead('list_bills', { clusterId });
  const { data: names = [] } = useRead('list_expense_names', { clusterId });
  const properties = usePropertyNames(clusterId) ?? [];
  const cameIn = toCents(line.amount) > 0;
  const { suggestion } = line;
  const isUnsure = suggestion !== null && !suggestion.isSure && answer.what === '';
  const maybe = isUnsure ? suggestedAnswer(line) : null;
  const billName = (id: string) => {
    const bill = bills?.find((one) => one.id === id);
    return bill ? t`${bill.title}, due ${dayName(bill.dueOn, today)}` : t`A bill`;
  };
  const maybeWords = () => {
    if (suggestion?.as === 'rent') {
      const lease = leases?.find(({ id }) => id === suggestion.leaseId);
      return t`Rent from ${lease ? namesOf(lease.tenants) : t`a tenant`}`;
    }
    if (suggestion?.as !== 'expense') return '';
    const place = properties.find(({ id }) => id === suggestion.propertyId)?.name ?? t`all of them`;
    return t`${suggestion.name ?? CATEGORIES[suggestion.category].label} for ${place}, like last time`;
  };
  return (
    <li className="row">
      <span className="date soft">{dayName(line.postedOn, today)}</span>
      <span className="grow">
        <span className="name">{line.description}</span>
        {maybe && (
          <button type="button" className="text-button" onClick={() => onAnswer(maybe)}>
            {maybeWords()}?
          </button>
        )}
      </span>
      <span className="number">{cameIn ? `+${dollars(line.amount)}` : dollars(line.amount)}</span>
      <span className="answer">
        <select
          className="input"
          aria-label={t`What is ${line.description}?`}
          value={answer.what}
          onChange={(event) => onAnswer({ ...answer, what: event.target.value })}
        >
          <option value="">{t`Skip for now`}</option>
          {cameIn &&
            leases?.map(({ id, tenants, place }) => (
              <option key={id} value={`rent ${id}`}>
                {tx`Rent from ${namesOf(tenants)}, ${placeWords(place)}`}
              </option>
            ))}
          {!cameIn &&
            bills
              ?.filter(({ expenseId }) => expenseId === null)
              .map(({ id }) => (
                <option key={id} value={`bill ${id}`}>
                  {tx`Pays ${billName(id)}`}
                </option>
              ))}
          {suggestion?.as === 'booked' && (
            <option value={`booked ${suggestion.expenseId}`}>{t`Already in your expenses`}</option>
          )}
          <option value="expense">{cameIn ? t`A refund` : t`An expense`}</option>
          <option value="ignore">{t`Not about my rentals`}</option>
        </select>
        {answer.what === 'expense' && (
          <>
            <select
              className="input"
              aria-label={t`Property`}
              value={answer.propertyId}
              onChange={(event) => onAnswer({ ...answer, propertyId: event.target.value })}
            >
              <option value="" disabled>{t`Which one?`}</option>
              {properties.map(({ id, name }) => (
                <option key={id} value={id}>
                  {name}
                </option>
              ))}
              <option value={SHARED}>{t`Shared by all`}</option>
            </select>
            <NameInput
              className="input"
              label={t`What for`}
              names={names}
              value={answer.name}
              onChange={(name) => {
                const known = names.find((one) => one.name.toLowerCase() === name.trim().toLowerCase());
                onAnswer({ ...answer, name, category: known?.category ?? answer.category });
              }}
            />
            <span className="category-pick">
              <CategorySelect
                value={answer.category}
                onChange={(category) => onAnswer({ ...answer, category })}
              />
            </span>
          </>
        )}
      </span>
    </li>
  );
}

function Handled({ clusterId, today }: { clusterId: string; today: string }) {
  const [isOpen, setOpen] = useState(false);
  const { data, error } = useRead(
    'list_bank_lines',
    isOpen ? { clusterId, today, status: 'all', limit: 500 } : null,
  );
  const takeBack = useAction(({ id, rentEntryId }: BankLineRecord) =>
    rentEntryId === null
      ? op('reopen_bank_lines', { clusterId, lineIds: [id] })
      : op('delete_rent_entry', { entryId: rentEntryId }),
  );
  const lines = data?.lines.filter(({ status }) => status !== 'open') ?? [];
  return (
    <details className="more after-list" onToggle={(event) => setOpen(event.currentTarget.open)}>
      <summary>{t`What you did with earlier lines`}</summary>
      <Problem error={takeBack.error ?? error} />
      {data && lines.length === 0 && <p className="nothing">{t`Nothing yet.`}</p>}
      <ul className="rows">
        {lines.map((line) => (
          <li key={line.id} className="row">
            <span className="date soft">{dayName(line.postedOn, today)}</span>
            <span className="grow">
              <span className="name">{line.description}</span>
              <span className="soft">{line.record ?? t`Not about your rentals`}</span>
            </span>
            <span className="number">{dollars(line.amount)}</span>
            <button
              type="button"
              className="text-button quiet"
              disabled={takeBack.isBusy}
              onClick={() => takeBack.run(line)}
            >{t`Take it back`}</button>
          </li>
        ))}
      </ul>
    </details>
  );
}
