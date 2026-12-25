import { expect, it } from 'vitest';
import { toVisits } from '../../src/client/visits.ts';
import type { AiChange } from '../../src/shared/ai-changes.ts';

const at = (time: string, fields: Partial<AiChange> = {}): AiChange => ({
  id: time,
  agent: 'Claude',
  person: 'Sam',
  summary: `At ${time}`,
  createdAt: `2026-12-23T${time}:00.000Z`,
  undo: 'possible',
  ...fields,
});

const times = (changes: AiChange[]) => toVisits(changes).map((visit) => visit.changes.map(({ id }) => id));

it('keeps what was done in one go together', () => {
  expect(times([at('18:40'), at('18:15'), at('18:14')])).toEqual([['18:40', '18:15', '18:14']]);
});

it('starts another visit after a break of more than half an hour', () => {
  expect(times([at('18:40'), at('18:09')])).toEqual([['18:40'], ['18:09']]);
});

it('keeps two AIs, and two people’s AIs, apart', () => {
  const changes = [at('18:03'), at('18:02', { agent: 'ChatGPT' }), at('18:01', { person: 'Bo' })];
  expect(times(changes)).toEqual([['18:03'], ['18:02'], ['18:01']]);
});

it('has no visits when nothing was done', () => {
  expect(toVisits([])).toEqual([]);
});
