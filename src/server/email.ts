import { t } from '../shared/translate.ts';
import type { EmailMessage } from './context.ts';

const RESEND_URL = 'https://api.resend.com/emails';
const RESEND_TIMEOUT_MS = 5000;

type SendEmail = (message: EmailMessage) => Promise<void>;

interface EmailSenderOptions {
  /** Empty when this install does not use Resend. */
  resendKey: string | undefined;
  from: string;
  backup: SendEmail;
  request?: (url: string, init: RequestInit) => Promise<Response>;
}

/** Resend sends a limited number of emails a day for free. When it refuses or fails, the backup sends. */
export function emailSender({
  resendKey,
  from,
  backup,
  request = (url, init) => fetch(url, init),
}: EmailSenderOptions): SendEmail {
  if (!resendKey) return backup;
  return async (message) => {
    const failure = await sendWithResend(message).catch((error: unknown) =>
      error instanceof Error ? error.name : 'unknown',
    );
    if (failure === null) return;
    console.warn(`Resend did not send an email (${failure}). Using the backup.`);
    await backup(message);
  };

  async function sendWithResend({
    fromName,
    replyTo,
    attachments,
    ...message
  }: EmailMessage): Promise<string | null> {
    const response = await request(RESEND_URL, {
      method: 'POST',
      headers: { authorization: `Bearer ${resendKey}`, 'content-type': 'application/json' },
      body: JSON.stringify({
        from: `${senderName(fromName)} <${from}>`,
        ...message,
        ...(replyTo ? { reply_to: replyTo } : {}),
        ...(attachments && {
          attachments: attachments.map(({ filename, content, type }) => ({
            filename,
            content,
            content_type: type,
          })),
        }),
      }),
      signal: AbortSignal.timeout(RESEND_TIMEOUT_MS),
    });
    if (response.ok) return null;
    const reason = await response.json<{ name?: string }>().catch(() => null);
    return `${response.status} ${reason?.name ?? 'no reason given'}`;
  }
}

/** People choose their own names, so what has a meaning in an email address is taken out. */
export function senderName(name: string | undefined): string {
  return name?.replace(/[^\p{L}\p{N}\p{M} .'-]/gu, '').trim() || 'ypuf';
}

export function escapeHtml(text: string): string {
  return text.replaceAll('&', '&amp;').replaceAll('<', '&lt;').replaceAll('"', '&quot;');
}

const FONT = "16px/1.5 -apple-system,'Segoe UI',Roboto,Helvetica,Arial,sans-serif";

/** The parts are HTML already, so whatever people typed has to be escaped by then. */
export function emailPage(parts: string[], width = 440): string {
  return `<div style="font:${FONT};color:#16203a;max-width:${width}px;margin:0 auto;padding:32px 16px">
${parts.join('\n')}
</div>`;
}

export function emailButton(url: string, label: string): string {
  return `<a href="${escapeHtml(url)}" style="display:inline-block;background:#ffd27a;color:#16203a;font-weight:600;text-decoration:none;border-radius:99px;padding:14px 28px">${escapeHtml(label)}</a>`;
}

/**
 * ypuf on a home screen gets no link. An iPhone would open it in the browser, which signs in there and uses up the code
 * that ypuf is waiting for.
 */
export function signInEmail(
  appUrl: string,
  email: string,
  code: string,
  { hasLink = true }: { hasLink?: boolean } = {},
): EmailMessage {
  const link = signInLink(appUrl, email, code);
  const typeIt = hasLink ? t`Or type this code:` : t`Type this code in ypuf to sign in as ${email}:`;
  const lasts = hasLink ? t`Both work for 10 minutes.` : t`It works for 10 minutes.`;
  const ignore = t`If you didn’t ask for this, ignore it and nothing will happen.`;
  return {
    to: email,
    subject: t`Your ypuf code is ${code}`,
    text: [
      ...(hasLink ? [`${t`Sign in to ypuf`}:\n${link}`] : []),
      `${typeIt} ${code}`,
      `${lasts} ${ignore}`,
    ].join('\n\n'),
    html: emailPage([
      ...(hasLink ? [`<p style="margin:0 0 24px">${emailButton(link, t`Sign in to ypuf`)}</p>`] : []),
      `<p style="margin:0 0 8px">${escapeHtml(typeIt)}</p>`,
      `<p style="margin:0 0 24px;font-size:32px;font-weight:600;letter-spacing:4px">${code}</p>`,
      `<p style="margin:0;color:#4c5875;font-size:14px">${lasts} ${ignore}</p>`,
    ]),
  };
}

/** The part after # never leaves the browser, so the code stays out of server logs. */
function signInLink(appUrl: string, email: string, code: string): string {
  const link = new URL('/sign-in', appUrl);
  link.hash = new URLSearchParams({ email, code }).toString();
  return link.toString();
}

const asParagraph = (words: string) => `<p style="margin:0 0 16px">${escapeHtml(words)}</p>`;

/** An email in plain words, with one button at most. */
export const letter = (
  paragraphs: string[],
  button?: { url: string; label: string },
  after: string[] = [],
) => ({
  text: [...paragraphs, ...(button ? [`${button.label}: ${button.url}`] : []), ...after].join('\n\n'),
  html: emailPage([
    ...paragraphs.map(asParagraph),
    ...(button ? [`<p style="margin:8px 0 24px">${emailButton(button.url, button.label)}</p>`] : []),
    ...after.map(asParagraph),
  ]),
});
