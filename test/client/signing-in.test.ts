import { describe, expect, it } from 'vitest';
import { goOn, type Pending, stillGood, whereTo } from '../../src/client/signing-in.ts';

const SENT_AT = Date.parse('2027-01-01T15:00:00Z');
const MINUTE = 60_000;
const ASKED: Pending = { email: 'sam@example.com', next: '/rent', agentRequest: null, sentAt: SENT_AT };

describe('a page that opens again while somebody looks up their code', () => {
  it('still waits for the code', () => {
    expect(goOn(ASKED, '', SENT_AT + 9 * MINUTE)).toEqual(ASKED);
  });

  it('starts over once the code is too old', () => {
    expect(goOn(ASKED, '', SENT_AT + 10 * MINUTE)).toBeNull();
  });

  it('starts over when nobody asked for a code, or when nobody knows when', () => {
    const { sentAt: _, ...fromBefore } = ASKED;
    expect(goOn(null, '', SENT_AT)).toBeNull();
    expect(goOn(fromBefore as Pending, '', SENT_AT)).toBeNull();
  });

  it('goes where the address says now, and not where somebody wanted to go earlier', () => {
    expect(goOn(ASKED, '?next=%2Fmailbox', SENT_AT)).toEqual({ ...ASKED, next: '/mailbox' });
    expect(goOn(ASKED, '?client_id=claude&sig=abc', SENT_AT)).toMatchObject({
      next: '/',
      agentRequest: 'client_id=claude&sig=abc',
    });
  });
});

describe('an AI that sent somebody here to connect it', () => {
  const REQUEST = `client_id=claude&exp=${SENT_AT / 1000 + 600}&sig=abc`;

  it('is forgotten when they come back without it', () => {
    expect(goOn({ ...ASKED, agentRequest: REQUEST }, '', SENT_AT)).toEqual(ASKED);
  });

  it('doesn’t keep them from signing in once its request is too old', () => {
    expect(stillGood(REQUEST, SENT_AT + 9 * MINUTE)).toBe(REQUEST);
    expect(stillGood(REQUEST, SENT_AT + 10 * MINUTE)).toBeNull();
    expect(stillGood(null, SENT_AT)).toBeNull();
  });
});

describe('where somebody goes after signing in', () => {
  it('never leaves ypuf', () => {
    expect(whereTo('?next=https%3A%2F%2Fevil.example')).toEqual({ next: '/', agentRequest: null });
  });
});
