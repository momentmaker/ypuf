import Anthropic from '@anthropic-ai/sdk';
import { describe, expect, it } from 'vitest';
import { readLabel } from '../src/server/label-reader.ts';
import { JPEG } from './samples.ts';

const PLATE = {
  is_label: true,
  kind: 'water_heater',
  brand: 'Everwarm',
  model: 'EW-40-2T',
  serial: 'A1609-55120',
  made: '2016-02',
  unclear: [] as string[],
};

const images = {
  input: () => {
    const handle = {
      transform: () => handle,
      output: async () => ({ response: () => new Response('small') }),
    };
    return handle;
  },
} as unknown as ImagesBinding;

/** What ypuf makes of an answer. */
function reading(answer: Record<string, unknown>) {
  const claude = new Anthropic({
    apiKey: 'a test key',
    maxRetries: 0,
    fetch: async () =>
      Response.json({
        id: 'msg_1',
        type: 'message',
        role: 'assistant',
        model: 'claude-haiku-5-5',
        content: [{ type: 'text', text: JSON.stringify({ ...PLATE, ...answer }) }],
        stop_reason: 'end_turn',
        usage: { input_tokens: 10, output_tokens: 10 },
      }),
  });
  const label = { bytes: JPEG.slice().buffer, contentType: 'image/jpeg', today: '2026-12-23' } as const;
  return readLabel(claude, images, label);
}

describe('reading a label', () => {
  it('says what the form needs', async () => {
    expect(await reading({})).toEqual({
      problem: null,
      kind: 'water_heater',
      brand: 'Everwarm',
      model: 'EW-40-2T',
      serial: 'A1609-55120',
      madeOn: '2016-02',
      unsure: [],
    });
  });

  it('says what is a guess', async () => {
    expect((await reading({ unclear: ['made'] })).unsure).toEqual(['madeOn']);
  });

  it.each(['2016', '2016-02'])('takes %s for when it was made', async (made) => {
    expect((await reading({ made })).madeOn).toBe(made);
  });

  it.each(['02/2016', '2016-02-03', 'week 9', '2031', '2027-01'])(
    'leaves out a date like %s',
    async (made) => {
      expect((await reading({ made })).madeOn).toBeNull();
    },
  );

  it('doesn’t make anything of a photo of a cat', async () => {
    expect(await reading({ is_label: false })).toMatchObject({ problem: 'unreadable', brand: null });
  });
});
