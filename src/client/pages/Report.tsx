import { useEffect } from 'react';
import { Link, useSearchParams } from 'react-router';
import { daysAfter } from '../../shared/dates.ts';
import { dayOf, localDate, longDay, weekday } from '../../shared/format.ts';
import {
  managerWords,
  moneyWords,
  type ReportSection,
  reportSections,
  type WeekReport,
} from '../../shared/report.ts';
import { say, t } from '../../shared/translate.ts';
import { useAccount } from '../account.tsx';
import { op } from '../api.ts';
import { useAction, useRead } from '../data.ts';
import { tx } from '../rich.tsx';
import { useSite } from '../site.tsx';
import { Problem } from '../ui/Field.tsx';
import { Icon, LitWindow } from '../ui/Icon.tsx';
import { Section } from '../ui/Section.tsx';
import { Page } from '../ui/Shell.tsx';
import { Failed } from './Failed.tsx';

const DAYS = 7;
const DATE = /^\d{4}-\d{2}-\d{2}$/;

export function ReportPage() {
  const today = localDate(new Date());
  const [params] = useSearchParams();
  const asked = params.get('through') ?? '';
  const through = DATE.test(asked) && asked < today ? asked : today;
  const { timeZone } = Intl.DateTimeFormat().resolvedOptions();
  const { data: report, error, reload } = useRead('get_report', { through, timeZone });
  if (error && !report) return <Failed error={error} onRetry={reload} />;
  return (
    <Page
      title={t`Your week`}
      subtitle={t`${longDay(daysAfter(through, 1 - DAYS), through)} to ${longDay(through, through)}`}
    >
      {report && <Week report={report} today={today} timeZone={timeZone} />}
    </Page>
  );
}

interface WeekProps {
  report: WeekReport;
  today: string;
  timeZone: string;
}

function Week({ report, today, timeZone }: WeekProps) {
  const sections = reportSections(report, today);
  const manager = managerWords(report);
  useEffect(() => {
    const target = window.location.hash.slice(1);
    if (target) document.getElementById(target)?.scrollIntoView();
  }, []);
  return (
    <>
      <div className="week-sum">
        <p>{moneyWords(report)}</p>
        {manager && <p className="soft">{tx`${manager} You kept it.`}</p>}
      </div>
      {sections.map((section) => (
        <Part key={section.title} {...section} />
      ))}
      {sections.length === 0 && (
        <p className="nothing">{t`A quiet week. Nothing happened, and nothing needs you.`}</p>
      )}
      <OtherWeeks through={report.through} today={today} />
      <ByEmail email={report.email} timeZone={timeZone} today={today} />
    </>
  );
}

function Part({ title, isOpen, rows, more }: ReportSection) {
  return (
    <Section title={title}>
      <ul className="rows week-rows">
        {rows.map(({ key, what, about, amount, path }) => (
          <li key={key} className="row">
            {isOpen && <LitWindow />}
            <span className="grow">
              {path === null ? (
                <span className="name">{what}</span>
              ) : (
                <Link to={path} className="name">
                  {what}
                </Link>
              )}
              <span className="soft">{about}</span>
            </span>
            {amount !== null && <span className="number">{amount}</span>}
          </li>
        ))}
      </ul>
      {more > 0 && <p className="soft after">{tx`And ${more} more`}</p>}
    </Section>
  );
}

function OtherWeeks({ through, today }: { through: string; today: string }) {
  const next = daysAfter(through, DAYS);
  const pathTo = (day: string) => (day < today ? `/report?through=${day}` : '/report');
  return (
    <nav className="other-weeks" aria-label={t`Other weeks`}>
      <Link to={pathTo(daysAfter(through, -DAYS))} className="back">
        <Icon name="back" size={18} />
        {t`The week before`}
      </Link>
      {through < today ? (
        <Link to={pathTo(next)} className="back forward">
          {next < today ? t`The week after` : t`This week`}
          <Icon name="forward" size={18} />
        </Link>
      ) : (
        <Link to="/year" className="back forward">
          {t`Your whole year`}
          <Icon name="forward" size={18} />
        </Link>
      )}
    </nav>
  );
}

type Email = WeekReport['email'];

function emailWords(email: Email, today: string, isDemo: boolean, address: string): string {
  if (!email) {
    const to = isDemo ? t`the address you sign in with` : address;
    return t`It covers Monday to Sunday and goes to ${to}. A week with nothing in it is skipped.`;
  }
  const day = dayOf(email.nextAt);
  const when = t`on ${say(weekday(day))}, ${longDay(day, today)}`;
  return isDemo
    ? t`The next one would come ${when}, but a demo sends no email.`
    : t`The next one comes ${when}, to ${email.to}.`;
}

function ByEmail({ email, timeZone, today }: { email: Email; timeZone: string; today: string }) {
  const { user } = useAccount();
  const site = useSite();
  const turn = useAction((isOn: boolean) => op('set_report_email', isOn ? { isOn, timeZone } : { isOn }));
  return (
    <Section title={t`On Monday mornings`} id="email">
      <label className="check">
        <input
          type="checkbox"
          checked={email !== null}
          disabled={turn.isBusy}
          onChange={(event) => turn.run(event.target.checked)}
        />
        {t`Email me every Monday at 7`}
      </label>
      <p className="hint">{emailWords(email, today, site?.isDemo ?? false, user.email)}</p>
      <Problem error={turn.error} />
    </Section>
  );
}
