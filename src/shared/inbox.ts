/** The part before the plus sign. The email rule at Cloudflare is for this name, whatever comes after the plus. */
export const INBOX_NAME = 'receipts';

export function inboxAddress(token: string, domain: string): string {
  return `${INBOX_NAME}+${token}@${domain}`;
}
