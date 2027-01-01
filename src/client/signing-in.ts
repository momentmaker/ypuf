import { CODE_LIFETIME_SECONDS } from '../shared/sign-in.ts';
import { safePath } from './links.ts';

interface Destination {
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
 * start over at the front page. The code they just read has to have somewhere to go.
 */
export function goOn(pending: Pending | null, search: string, now: number): Pending | null {
  const isWaiting = pending !== null && now < pending.sentAt + CODE_LIFETIME_SECONDS * 1000;
  if (!isWaiting) return null;
  return search ? { ...pending, ...whereTo(search) } : pending;
}
