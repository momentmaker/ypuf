import { FILING } from '../shared/filing.ts';
import { listOf } from '../shared/format.ts';
import { headlineOf, signUpPath, standingOf, whatItMeans } from '../shared/public-answer.ts';
import type { PublicAnswer } from '../shared/taxes.ts';
import { plural, say, t } from '../shared/translate.ts';
import type { EmailMessage } from './context.ts';
import { emailButton, emailPage, escapeHtml } from './email.ts';

const SMALL = 'margin:24px 0 0;color:#4c5875;font-size:14px';

interface FirstEmail {
  id: string;
  to: string;
  isConfirmed: boolean;
  appUrl: string;
}

/** Such as "when the new county values for 1204 Alder St are out, and the day ypuf opens". */
function whenWords({ homes, wantsOpening }: { homes: string[]; wantsOpening: boolean }): string {
  if (homes.length === 0) return t`the day ypuf opens`;
  const values = t`when the new county values for ${listOf(homes)} are out`;
  return wantsOpening ? t`${values}, and the day ypuf opens` : values;
}

export function firstEmail(
  list: { homes: string[]; wantsOpening: boolean },
  { id, to, isConfirmed, appUrl }: FirstEmail,
): EmailMessage {
  const link = new URL(`/reminders/${id}`, appUrl).toString();
  const when = isConfirmed
    ? t`We’ll write ${whenWords(list)}.`
    : t`You asked us to write ${whenWords(list)}. Is that right?`;
  const label = isConfirmed ? t`See my list` : t`Yes, write to me`;
  const small = isConfirmed
    ? t`Changed your mind? The same link takes you off the list.`
    : t`If this wasn’t you, do nothing. We’ll forget this address in 3 days.`;
  return {
    to,
    subject: isConfirmed ? t`It’s on your list` : t`One click, and we’ll write to you`,
    text: `${when}\n\n${label}: ${link}\n\n${small}`,
    html: emailPage([
      `<p style="margin:0 0 24px">${escapeHtml(when)}</p>`,
      `<p style="margin:0">${emailButton(link, label)}</p>`,
      `<p style="${SMALL}">${small}</p>`,
    ]),
  };
}

export interface HomeNews {
  address: string;
  county: string;
  /** Null when the county no longer has the home under that number. */
  answer: PublicAnswer | null;
}

interface Recipient {
  id: string;
  to: string;
  appUrl: string;
  isOpen: boolean;
  /** They also asked about the day ypuf opens, and it hasn't. */
  willHearMore: boolean;
}

function subjectOf(news: HomeNews[]): string {
  const [first] = news;
  if (news.length !== 1 || !first) return t`New county values for your ${plural(news.length, 'home')}`;
  if (first.answer?.verdict !== 'protest') return t`New county value for ${first.address}`;
  return `${first.address}: ${headlineOf(first.answer).replace(/[.。]$/, '')}`;
}

/** Where to go from here. Until ypuf is open, that's the county's own site. */
function nextStep(
  answer: PublicAnswer,
  { appUrl, isOpen }: Recipient,
): { label: string; url: string } | null {
  if (answer.verdict !== 'protest' || !answer.season.isOpen) return null;
  if (isOpen) {
    return {
      label: t`Get the case and the letter`,
      url: new URL(signUpPath(answer.home), appUrl).toString(),
    };
  }
  const link = FILING[answer.home.county].steps[0]?.link;
  return link ? { ...link, label: say(link.label) } : null;
}

export function valuesEmail(news: HomeNews[], recipient: Recipient & { today: string }): EmailMessage {
  const { id, to, appUrl, today, willHearMore } = recipient;
  const parts = news.map(({ address, county, answer }) => ({
    title: answer ? `${address}: ${headlineOf(answer)}` : address,
    lines: answer
      ? [standingOf(answer), whatItMeans(answer, today)]
      : [t`${county} County lists this home differently now. Look it up again to see its new value.`],
    next: answer
      ? nextStep(answer, recipient)
      : { label: t`Look it up`, url: new URL('/check', appUrl).toString() },
  }));
  const list = new URL(`/reminders/${id}`, appUrl).toString();
  const goodbye = willHearMore
    ? t`You’ll hear from us once more, the day ypuf opens.`
    : t`That’s the email you asked for, and we’ve now forgotten your address.`;
  return {
    to,
    subject: subjectOf(news),
    text: [
      ...parts.map(({ title, lines, next }) =>
        [title, ...lines, ...(next ? [`${next.label}: ${next.url}`] : [])].join('\n'),
      ),
      willHearMore ? `${goodbye} ${t`Rather not?`} ${list}` : goodbye,
    ].join('\n\n'),
    html: emailPage(
      [
        ...parts.map(
          ({ title, lines, next }) => `<h2 style="margin:0 0 8px;font-size:20px">${escapeHtml(title)}</h2>
${lines.map((line) => `<p style="margin:0 0 8px">${escapeHtml(line)}</p>`).join('\n')}
<p style="margin:16px 0 32px">${next ? emailButton(next.url, next.label) : ''}</p>`,
        ),
        `<p style="${SMALL}">${goodbye}${willHearMore ? ` <a href="${escapeHtml(list)}" style="color:#4c5875">${t`Rather not?`}</a>` : ''}</p>`,
      ],
      560,
    ),
  };
}

export function openingEmail({ to, appUrl }: { to: string; appUrl: string }): EmailMessage {
  const says = t`You asked us to tell you when ypuf opens. It’s open. Come on in and add your first rental.`;
  const goodbye = t`We won’t write to you about this again.`;
  const url = new URL('/sign-in', appUrl).toString();
  return {
    to,
    subject: t`ypuf is open`,
    text: `${says}\n\n${url}\n\n${goodbye}`,
    html: emailPage([
      `<p style="margin:0 0 24px">${says}</p>`,
      `<p style="margin:0">${emailButton(url, t`Come on in`)}</p>`,
      `<p style="${SMALL}">${goodbye}</p>`,
    ]),
  };
}
