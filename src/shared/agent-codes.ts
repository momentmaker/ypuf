export const AGENT_CODE_MINUTES = 15;

export interface AgentCode {
  code: string;
  expiresAt: string;
}

/** What someone texts their AI. The code in it is worthless a moment later, so it can stay in the chat. */
export const pairingMessage = (site: string, code: string): string =>
  [
    'Connect yourself to ypuf, where I keep my rentals.',
    `Read ${site}/agents.md and do what it says, on your own computer.`,
    `My one-time code is ${code}. It works for ${AGENT_CODE_MINUTES} minutes.`,
    'Keep the key you get somewhere private, and never text it to me or anyone.',
  ].join(' ');
