import { expect, it } from 'vitest';
import { pairingMessage } from '../src/shared/agent-codes.ts';

it('tells an AI where to go, what the code is, and to keep the key to itself, in one text', () => {
  const message = pairingMessage('https://example.com', 'K7QXM-4M2PD');
  for (const words of ['https://example.com/agents.md', 'K7QXM-4M2PD', '15 minutes', 'never text it']) {
    expect(message).toContain(words);
  }
  expect(message.length).toBeLessThan(400);
});
