import type { Answers } from '../shared/papers/paper.ts';

const PREFIX = 'paper ';

/** What was typed stays in this tab, so that a reload or a look at another page doesn't lose it. */
export function answersBefore(key: string): Answers {
  try {
    return JSON.parse(sessionStorage.getItem(PREFIX + key) ?? '{}') as Answers;
  } catch {
    return {};
  }
}

export const keepAnswers = (key: string, answers: Answers): void =>
  sessionStorage.setItem(PREFIX + key, JSON.stringify(answers));

/** For whoever signs in next on the same computer. */
export function forgetAnswers(): void {
  for (const key of Object.keys(sessionStorage)) {
    if (key.startsWith(PREFIX)) sessionStorage.removeItem(key);
  }
}
