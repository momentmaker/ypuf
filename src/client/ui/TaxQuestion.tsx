import { type ReactNode, useState } from 'react';
import { Link } from 'react-router';
import type { IrsPage } from '../../shared/irs.ts';
import { say, t } from '../../shared/translate.ts';
import type { YearEndCheck } from '../../shared/year-end.ts';
import { op } from '../api.ts';
import { useAction } from '../data.ts';
import { SHARED } from '../draft.ts';
import { expensesPath } from '../links.ts';
import { tx } from '../rich.tsx';
import { FINE_WORDS, nextQuestion, QUESTION_THINGS } from '../tax-box.ts';
import { Problem } from './Field.tsx';
import './room-card.css';
import './tax-question.css';
import { Thing } from './Thing.tsx';
import { WorkAdvice } from './WorkAdvice.tsx';

interface TaxYear {
  clusterId: string;
  year: number;
}

interface TaxQuestionsProps extends TaxYear {
  checks: YearEndCheck[];
  canWrite: boolean;
}

/** One question at a time, beside the box that fills up with the answers. */
export function TaxQuestions({ clusterId, year, checks, canWrite }: TaxQuestionsProps) {
  const [skipped, setSkipped] = useState<string[]>([]);
  const [last, setLast] = useState<YearEndCheck | null>(null);
  const next = canWrite ? nextQuestion(checks, skipped) : null;
  const left = checks.filter(({ isAnswered }) => !isAnswered).length;
  const isLastFine = checks.some(({ id, isAnswered }) => id === last?.id && isAnswered);
  return (
    <section className="room-card tax-question no-print" aria-live="polite">
      {next ? (
        <Question
          key={next.id}
          clusterId={clusterId}
          year={year}
          check={next}
          onFine={() => setLast(next)}
          {...(left > 1 && {
            onSkip: () => setSkipped((now) => (now.length + 1 >= left ? [next.id] : [...now, next.id])),
          })}
        />
      ) : (
        <Ready clusterId={clusterId} year={year} left={left} />
      )}
      {last && isLastFine && (
        <Undo clusterId={clusterId} year={year} check={last} onUndone={() => setLast(null)} />
      )}
    </section>
  );
}

function Undo({ clusterId, year, check, onUndone }: TaxYear & { check: YearEndCheck; onUndone: () => void }) {
  const undo = useAction(async () => {
    await op('answer_tax_question', { clusterId, year, questionId: check.id, isFine: false });
    onUndone();
  });
  return (
    <p role="status" className="soft">
      {tx`In the box: “${say(check.title)}”. ${(
        <button
          type="button"
          className="text-button"
          disabled={undo.isBusy}
          onClick={() => undo.run()}
        >{t`Undo`}</button>
      )}`}
      <Problem error={undo.error} />
    </p>
  );
}

interface QuestionProps extends TaxYear {
  check: YearEndCheck;
  onFine: () => void;
  onSkip?: () => void;
}

function Question({ clusterId, year, check, onFine, onSkip }: QuestionProps) {
  const { id: questionId, kind, title, words, page } = check;
  const fine = useAction(async () => {
    await op('answer_tax_question', { clusterId, year, questionId, isFine: true });
    onFine();
  });
  // Often the biggest deduction there is, so nobody should wave it away.
  const isWorthIt = kind === 'depreciation';
  return (
    <>
      <Thing name={QUESTION_THINGS[kind]} />
      <h2>{say(title)}</h2>
      <p>{say(words)}</p>
      <div className="tax-answers">
        {isWorthIt && <Remedy clusterId={clusterId} year={year} check={check} isMain />}
        <button
          type="button"
          className={isWorthIt ? 'text-button' : 'button'}
          disabled={fine.isBusy}
          onClick={() => fine.run()}
        >
          {fine.isBusy ? t`Saving…` : FINE_WORDS[kind]}
        </button>
        {!isWorthIt && <Remedy clusterId={clusterId} year={year} check={check} />}
        {page && <IrsLink page={page} />}
        {onSkip && (
          <button type="button" className="text-button quiet" onClick={onSkip}>{t`Skip it for now`}</button>
        )}
      </div>
      <Problem error={fine.error} />
    </>
  );
}

/** What changes the books, instead of saying that they're fine. */
export function Remedy({
  clusterId,
  year,
  check,
  isMain = false,
}: TaxYear & { check: YearEndCheck; isMain?: boolean }) {
  const { kind, propertyId, expense } = check;
  if (kind === 'depreciation') {
    return (
      <Link
        className={isMain ? 'button' : 'text-button'}
        to={`/properties/${propertyId}/edit`}
      >{t`Fill it in`}</Link>
    );
  }
  return (
    <>
      {expense && (
        <WorkAdvice
          cost={{ clusterId, propertyId, isRecorded: true, ...expense }}
          onChoose={async (choice) => {
            await op('update_expense', { expenseId: expense.id, ...choice });
            // Whoever thought about it and keeps it has answered the question.
            if (choice.category === expense.category) {
              await op('answer_tax_question', { clusterId, year, questionId: check.id, isFine: true });
            }
          }}
        />
      )}
      <ShowMe clusterId={clusterId} year={year} check={check} />
    </>
  );
}

export function ShowMe({ clusterId, year, check }: TaxYear & { check: YearEndCheck }): ReactNode {
  const { kind, propertyId, look } = check;
  if (!look && kind !== 'no_property') return null;
  const property = kind === 'no_property' ? SHARED : propertyId;
  const path = expensesPath({ cluster: clusterId, year, property, ...look });
  return <Link className="text-button" to={path}>{t`Show me`}</Link>;
}

export function IrsLink({ page }: { page: IrsPage }) {
  return (
    <a
      className="text-button quiet"
      href={page.url}
      target="_blank"
      rel="noreferrer"
      title={say(page.title)}
    >{t`What the IRS says`}</a>
  );
}

function Ready({ clusterId, year, left }: TaxYear & { left: number }) {
  return (
    <>
      <h2>{left === 0 ? t`It’s all in the box.` : t`The tax pack`}</h2>
      <p>{t`One ZIP for your tax preparer: the numbers, every expense, the rent you got, and every receipt, filed by rental and tax line.`}</p>
      <div className="tax-answers">
        <a className="button" href={`/api/tax-pack/${clusterId}/${year}`} download>{t`Get the tax pack`}</a>
        <a
          className="text-button"
          href={`/api/tax-time/${clusterId}/${year}`}
          download
        >{t`Only the numbers`}</a>
      </div>
    </>
  );
}
