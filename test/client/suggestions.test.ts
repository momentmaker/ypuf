import { describe, expect, it } from 'vitest';
import { suggestionsFor } from '../../src/client/demo/suggestions.ts';
import { DEMO_ASK_IDS } from '../../src/shared/demo.ts';

describe('what the demo offers to ask', () => {
  it('is everything its AI knows', () => {
    expect(suggestionsFor('/', []).toSorted()).toEqual(DEMO_ASK_IDS.toSorted());
  });

  it.each([
    ['/year', 'year'],
    ['/rules', 'rules'],
    ['/report', 'monday'],
  ])('starts on %s with what fits there', (path, ask) => {
    expect(suggestionsFor(path, [])[0]).toBe(ask);
  });

  it('leaves out what was asked already', () => {
    expect(suggestionsFor('/', ['week'])).not.toContain('week');
  });
});
