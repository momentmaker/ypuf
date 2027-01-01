import { CODE_LIFETIME_SECONDS } from '../shared/sign-in.ts';
import { safePath } from './links.ts';

export interface Destination {
  /** Where to go after signing in. */
  next: string;
  /** Set when an AI agent sent the person here to connect it. */
  agentRequest: string | null;
}

export interface Pending extends Destination {
  email: string;
  sentAt: number;
}

export function whereTo(search: string): Destination {
  const params = new URLSearchParams(search);
  return {
    next: safePath(params.get('next')),
    agentRequest: params.has('sig') ? search.slice(1) : null,
  };
}

/**
 * A phone often loads the page again when somebody comes back from their email, and ypuf on a home screen may even
 * start over at the front page. The code they just read has to have somewhere to go. An AI is different: whoever comes
 * back without it in the address may have given up on connecting it.
 */
export function goOn(pending: Pending | null, search: string, now: number): Pending | null {
  const isWaiting = pending !== null && now < pending.sentAt + CODE_LIFETIME_SECONDS * 1000;
  if (!isWaiting) return null;
  return { ...pending, ...(search ? whereTo(search) : { agentRequest: null }) };
}

/** What the sign-in library says about the code itself. After anything else, the same code may still work. */
export const REFUSED_CODE = ['INVALID_OTP', 'OTP_EXPIRED', 'TOO_MANY_ATTEMPTS'];

/** An AI's request ends at a time of its own, maybe before the code does, and then nobody could sign in with it. */
export function stillGood(agentRequest: string | null, now: number): string | null {
  const end = new URLSearchParams(agentRequest ?? '').get('exp');
  return end && now >= Number(end) * 1000 ? null : agentRequest;
}
