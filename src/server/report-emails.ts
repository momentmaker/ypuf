import { daysAfter } from '../shared/dates.ts';
import { localDate, longDay, plural, weekday } from '../shared/format.ts';
import { dollars } from '../shared/money.ts';
import {
  managerWords,
  moneyWords,
  openCount,
  type ReportRow,
  type ReportSection,
  reportSections,
  type WeekReport,
} from '../shared/report.ts';
import type { AccountContext, EmailMessage } from './context.ts';
import { escapeHtml } from './email.ts';
import { readReport } from './operations/reports.ts';
import { nextMonday } from './time-zones.ts';

/** Leaves room in the hourly run for everything else. Whoever is left gets it an hour later. */
const MOST_PER_RUN = 100;
const MS_PER_HOUR = 60 * 60 * 1000;

interface DueReport {
  userId: string;
  email: string;
  timeZone: string;
  nextAt: string;
}

/** Sends the Monday report to everyone whose Monday morning has come. */
export async function sendDueReports(base: Omit<AccountContext, 'actor'>): Promise<void> {
  if (base.settings.isDemo) return;
  const { results } = await base.db
    .prepare(
      `SELECT r.user_id AS userId, u.email, r.time_zone AS timeZone, r.next_at AS nextAt
       FROM report_emails r JOIN "user" u ON u.id = r.user_id
       WHERE r.next_at <= ? ORDER BY r.next_at LIMIT ${MOST_PER_RUN}`,
    )
    .bind(base.now.toISOString())
    .all<DueReport>();
  const failures: unknown[] = [];
  for (const due of results) {
    if (!(await takeTurn(base, due))) continue;
    try {
      await sendReport(base, due);
    } catch (error) {
      failures.push(error);
      await tryLaterToday(base, due);
    }
  }
  if (failures.length > 0) throw new AggregateError(failures, 'Some Monday reports were not sent');
}

/** Moves on to next week before sending, so that nobody ever gets the same report twice. */
async function takeTurn({ db, now }: Pick<AccountContext, 'db' | 'now'>, due: DueReport): Promise<boolean> {
  const { meta } = await db
    .prepare('UPDATE report_emails SET next_at = ? WHERE user_id = ? AND next_at = ?')
    .bind(nextMonday(now, due.timeZone).toISOString(), due.userId, due.nextAt)
    .run();
  return meta.changes > 0;
}

/** Old news isn't worth an email, so a report that can't go out on its day is dropped. */
async function tryLaterToday(
  { db, now }: Pick<AccountContext, 'db' | 'now'>,
  { userId, timeZone, nextAt }: DueReport,
): Promise<void> {
  const inAnHour = new Date(now.getTime() + MS_PER_HOUR);
  if (localDate(inAnHour, timeZone) !== localDate(new Date(nextAt), timeZone)) return;
  await db
    .prepare('UPDATE report_emails SET next_at = ? WHERE user_id = ?')
    .bind(inAnHour.toISOString(), userId)
    .run();
}

async function sendReport(
  base: Omit<AccountContext, 'actor'>,
  { userId, email, timeZone, nextAt }: DueReport,
): Promise<void> {
  const lastSunday = daysAfter(localDate(new Date(nextAt), timeZone), -1);
  const ctx = { ...base, actor: { userId, agentName: null, canWrite: false } };
  const report = await readReport(ctx, lastSunday, timeZone);
  const sections = reportSections(report, localDate(base.now, timeZone), timeZone);
  if (sections.length === 0) return;
  await base.sendEmail(reportEmail(report, sections, { to: email, appUrl: base.settings.appUrl }));
}

function subjectOf({ rent, spent }: WeekReport, sections: ReportSection[]): string {
  const open = openCount(sections);
  const parts = [
    rent.count > 0 && `${dollars(rent.total)} in`,
    spent.count > 0 && `${dollars(spent.total)} out`,
    open > 0 && `${plural(open, 'thing')} open`,
  ].filter((part) => part !== false);
  return parts.length > 0 ? `Your week: ${parts.join(', ')}` : 'Your week';
}

const moreWords = (more: number) => `And ${more} more`;

function reportEmail(
  report: WeekReport,
  sections: ReportSection[],
  { to, appUrl }: { to: string; appUrl: string },
): EmailMessage {
  const { from, through } = report;
  const linkTo = (path: string) => new URL(path, appUrl).toString();
  const days = `${weekday(from)}, ${longDay(from, through)} to ${weekday(through)}, ${longDay(through, through)}`;
  const summary = [moneyWords(report), managerWords(report)].filter((words) => words !== null);
  const stop = linkTo('/report#email');
  return {
    to,
    subject: subjectOf(report, sections),
    text: [
      days,
      summary.join('\n'),
      ...sections.map(({ title, rows, more }) =>
        [title.toUpperCase(), ...rows.map(textRow), ...(more > 0 ? [moreWords(more)] : [])].join('\n'),
      ),
      `See it on ypuf: ${linkTo(`/report?through=${through}`)}`,
      `You asked for this on Mondays. Stop it here: ${stop}`,
    ].join('\n\n'),
    html: `<div style="font:16px/1.5 -apple-system,'Segoe UI',Roboto,Helvetica,Arial,sans-serif;color:#16203a;max-width:560px;margin:0 auto;padding:32px 16px">
<p style="margin:0 0 4px;color:#4c5875">${days}</p>
<p style="margin:0 0 4px;font-size:20px;font-weight:600">${escapeHtml(summary[0] ?? '')}</p>
${summary[1] ? `<p style="margin:0;color:#4c5875">${escapeHtml(summary[1])}</p>` : ''}
${sections.map((section) => htmlSection(section, linkTo)).join('\n')}
<p style="margin:32px 0 24px"><a href="${escapeHtml(linkTo('/'))}" style="display:inline-block;background:#ffd27a;color:#16203a;font-weight:600;text-decoration:none;border-radius:99px;padding:14px 28px">Open ypuf</a></p>
<p style="margin:0;color:#4c5875;font-size:14px">You asked for this on Mondays. <a href="${escapeHtml(stop)}" style="color:#4c5875">Stop it here</a>.</p>
</div>`,
  };
}

function textRow({ what, about, amount }: ReportRow): string {
  return `- ${what} (${about})${amount === null ? '' : `: ${amount}`}`;
}

function htmlSection({ title, rows, more }: ReportSection, linkTo: (path: string) => string): string {
  const cell = 'padding:10px 0;border-top:1px solid #dfe3ee;vertical-align:top';
  const name = ({ what, path }: ReportRow) =>
    path === null
      ? escapeHtml(what)
      : `<a href="${escapeHtml(linkTo(path))}" style="color:#16203a">${escapeHtml(what)}</a>`;
  const line = (row: ReportRow) =>
    `<tr><td style="${cell}">${name(row)}<br><span style="color:#4c5875;font-size:14px">${escapeHtml(row.about)}</span></td><td align="right" style="${cell};padding-left:16px;white-space:nowrap">${escapeHtml(row.amount ?? '')}</td></tr>`;
  return `<h2 style="margin:32px 0 8px;font-size:17px">${title}</h2>
<table width="100%" cellpadding="0" cellspacing="0" style="border-collapse:collapse;font-size:16px;line-height:1.4">${rows.map(line).join('')}</table>${more > 0 ? `<p style="margin:8px 0 0;color:#4c5875;font-size:14px">${moreWords(more)}</p>` : ''}`;
}
