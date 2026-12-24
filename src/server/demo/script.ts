import type { DemoAnswer } from '../../shared/demo.ts';
import type { Stage } from './stage.ts';

export type Answer = Omit<DemoAnswer, 'steps'>;

/** Runs an operation as the AI, and notes in plain words what for. */
export type Use = <Result = { id: string }>(
  words: string,
  tool: string,
  input?: Record<string, unknown>,
) => Promise<Result>;

export type Script = (use: Use, stage: Stage) => Promise<Answer>;

export const done = (says: string, to: string, label: string): Answer => ({
  says,
  next: { to, label },
  isWaiting: false,
});

/** One line each, without the ones that don't apply. */
export const inLines = (...lines: (string | false | null | undefined)[]): string =>
  lines.filter(Boolean).join('\n');
