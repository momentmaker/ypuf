import { describe, expect, it } from 'vitest';
import { taxHeading } from '../../src/client/headings.ts';
import { nextQuestion, papersIn } from '../../src/client/tax-box.ts';

const ask = (id: string, isAnswered = false) => ({ id, isAnswered });

describe('the next question for the tax return', () => {
  const all = [ask('a', true), ask('b'), ask('c')];

  it('is the first one without an answer', () => {
    expect(nextQuestion(all, [])?.id).toBe('b');
  });

  it('waits when the owner wants to skip it, but only until the others are answered', () => {
    expect(nextQuestion(all, ['b'])?.id).toBe('c');
    expect(nextQuestion(all, ['b', 'c'])?.id).toBe('b');
  });

  it('is none once everything is answered', () => {
    expect(nextQuestion([ask('a', true)], [])).toBeNull();
  });
});

describe('what is in the box for the tax preparer', () => {
  it.each([
    [0, [ask('a'), ask('b')]],
    [1, [ask('a', true), ask('b'), ask('c')]],
    [2, [ask('a', true), ask('b', true)]],
    // More questions than papers fit, and it's never full before the last answer.
    [6, Array.from({ length: 30 }, (_, i) => ask(String(i), i < 29))],
    [7, Array.from({ length: 30 }, (_, i) => ask(String(i), true))],
  ])('is %i papers', (count, checks) => {
    expect(papersIn(checks).inside).toBe(count);
  });
});

describe('the heading of tax time', () => {
  it.each([
    [3, '2026-12-29', '3 questions before 2026 is ready.'],
    [1, '2027-01-05', '1 question before 2026 is ready.'],
    [0, '2027-01-05', '2026 is ready for your tax preparer.'],
    // More can still happen this year.
    [0, '2026-12-29', '2026 is ready so far.'],
  ])('with %i questions left on %s', (left, today, words) => {
    expect(taxHeading(left, 2026, today)).toBe(words);
  });
});
