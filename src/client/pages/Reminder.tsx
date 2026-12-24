import { useEffect, useState } from 'react';
import { Link, useParams } from 'react-router';
import { listOf } from '../../shared/format.ts';
import { ApiError, type ReminderList, reminders } from '../api.ts';
import { useAction } from '../data.ts';
import { Backdrop, Say } from '../street/Backdrop.tsx';
import { Problem } from '../ui/Field.tsx';
import { useDocumentTitle } from '../ui/Shell.tsx';
import { Neighbors } from './Neighbors.tsx';
import './sign-in.css';
import './check.css';
import { t } from '../../shared/translate.ts';

/** Where the link in a reminder email goes. Opening it is the yes, and here's also the way off. */
export function ReminderPage() {
  const { id = '' } = useParams();
  const [list, setList] = useState<ReminderList | null>(null);
  const [problem, setProblem] = useState<ApiError | null>(null);
  const [isGone, setGone] = useState(false);
  useDocumentTitle(t`Your list`);
  useEffect(() => {
    reminders
      .open(id)
      .then(setList, (thrown: unknown) =>
        setProblem(
          thrown instanceof ApiError
            ? thrown
            : new ApiError('internal', t`Something went wrong. Reload the page.`),
        ),
      );
  }, [id]);
  const drop = useAction(async () => {
    await reminders.drop(id);
    setGone(true);
  });
  return (
    <Backdrop className="sign-in check-page">
      <header className="top-bar on-sky">
        <Link to="/" className="name">{t`ypuf`}</Link>
      </header>
      <main>
        <Say isLive>
          {isGone && <Gone />}
          {!isGone && list && (
            <>
              <h1>{t`You’re on the list.`}</h1>
              <p>{promiseOf(list)}</p>
              <p className="next">
                <Link to="/check" className="button">{t`Check another home`}</Link>
                <button
                  type="button"
                  disabled={drop.isBusy}
                  onClick={() => drop.run()}
                >{t`Take me off`}</button>
              </p>
              <Problem error={drop.error} />
            </>
          )}
          {problem && (
            <>
              <h1>{problem.code === 'not_found' ? t`That’s an old link.` : t`Not right now.`}</h1>
              <p>{problem.message}</p>
              <p className="next">
                <Link to="/check" className="button">{t`Check a home`}</Link>
              </p>
            </>
          )}
        </Say>
        <Neighbors />
      </main>
    </Backdrop>
  );
}

function promiseOf({ homes, wantsOpening }: ReminderList): string {
  const opening = t`the day ypuf opens`;
  if (homes.length === 0) return t`We’ll write to you ${opening}, and that’s all.`;
  const values = t`We’ll write when the new county values for ${listOf(homes)} are out`;
  return wantsOpening ? t`${values}, and again ${opening}.` : t`${values}, and that’s all.`;
}

function Gone() {
  return (
    <>
      <h1>{t`Done. You’re off the list.`}</h1>
      <p>{t`We’ve deleted your email address.`}</p>
    </>
  );
}
