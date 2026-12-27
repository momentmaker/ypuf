import { describe, expect, it } from 'vitest';
import { importedWords } from '../../src/client/statement.ts';

describe('what came in with a file from the bank', () => {
  it.each([
    [{ added: 2, alreadyHere: 0, skipped: 0 }, 'Added 2 lines.'],
    [{ added: 1, alreadyHere: 1, skipped: 0 }, 'Added 1 line. 1 was already here.'],
    [{ added: 0, alreadyHere: 3, skipped: 2 }, 'Added 0 lines. 3 were already here. Couldn’t read 2 rows.'],
  ])('says %o', (imported, words) => {
    expect(importedWords(imported)).toBe(words);
  });
});
