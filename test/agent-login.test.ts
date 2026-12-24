import { describe, expect, it } from 'vitest';
import { loginMessage } from '../src/shared/agent-login.ts';

describe('the text that sends an AI to ypuf', () => {
  it('asks for a place to put the login, and says where to go, without any secret in it', () => {
    const message = loginMessage('https://example.com', false);
    for (const words of ['vault', 'https://example.com/agents.md']) expect(message).toContain(words);
    expect(message).not.toMatch(/ypuf_|code/);
  });

  it('says that the demo is meant, so that an AI doesn’t stop at made-up rentals', () => {
    expect(loginMessage('https://example.com', true)).toContain('made up');
  });
});
