import { describe, expect, it } from 'vitest';
import { notesAbout } from '../../src/client/rooms.ts';

const note = (leaseId: string, words: string) => ({
  leaseId,
  moment: 'in' as const,
  room: 'Kitchen',
  note: words,
});

describe('the notes about a room after a renewal', () => {
  it('are all there, and only the one on this lease can be changed here', () => {
    const notes = [note('first', 'Oven door broken'), note('renewal', 'Oven replaced')];
    expect(notesAbout({ notes, leaseId: 'renewal', room: 'Kitchen', moment: 'in' })).toEqual({
      own: 'Oven replaced',
      earlier: ['Oven door broken'],
    });
  });

  it('leave this lease’s own one empty when only an earlier one has any', () => {
    const notes = [note('first', 'Oven door broken')];
    expect(notesAbout({ notes, leaseId: 'renewal', room: 'Kitchen', moment: 'in' })).toEqual({
      own: '',
      earlier: ['Oven door broken'],
    });
  });

  it('are only about that room and that day', () => {
    const notes = [note('first', 'Oven door broken')];
    const elsewhere = [
      notesAbout({ notes, leaseId: 'first', room: 'Bathroom', moment: 'in' }),
      notesAbout({ notes, leaseId: 'first', room: 'Kitchen', moment: 'out' }),
    ];
    expect(elsewhere).toEqual([
      { own: '', earlier: [] },
      { own: '', earlier: [] },
    ]);
  });
});
