import { t } from './translate.ts';

/** A login that a person makes for their AI. The key is its password, and it's only shown once. */
export interface AgentLogin {
  id: string;
  name: string;
  key: string;
}

/** What someone texts their AI first. The password never goes in a text, so this only asks where to put it. */
export const loginMessage = (site: string, isDemo: boolean): string =>
  [
    t`I keep my rentals in ypuf, and I made you a login for it at ${site}/agent.`,
    t`Send me the link to your vault, and I’ll save it there.`,
    t`Once it’s in, read ${site}/agents.md, sign in, and tell me what needs me.`,
    ...(isDemo ? [t`It’s a demo, so the rentals are made up. That’s the one I want to try with you.`] : []),
  ].join(' ');
