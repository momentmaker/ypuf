import { describe, expect, it } from 'vitest';
import { forgetAbout, forgetJustDone, lastDone, noteDone } from '../../src/client/just-done.ts';

const done = (words: string, ids: string[] = []) => ({ words, ids, undo: async () => {} });

describe('the note about what was just done', () => {
  it('stays when an older one was taken back meanwhile', () => {
    // #given
    const older = done('Rent is in the books.');
    const newer = done('sink.jpg is deleted.');
    noteDone(older);
    noteDone(newer);
    // #when
    forgetJustDone(older);
    // #then
    expect(lastDone()).toBe(newer);
  });

  it('goes once its own Undo is through', () => {
    // #given
    const only = done('Rent is in the books.');
    noteDone(only);
    // #when
    forgetJustDone(only);
    // #then
    expect(lastDone()).toBeNull();
  });

  it('goes when the same file comes back in another place', () => {
    // #given
    noteDone(done('sink.jpg is deleted.', ['f1']));
    // #when
    forgetAbout(['f1']);
    // #then
    expect(lastDone()).toBeNull();
  });
});
