import Anthropic from '@anthropic-ai/sdk';
import { describe, expect, it } from 'vitest';
import { readLease } from '../src/server/lease-reader.ts';
import type { Picture } from '../src/server/picture-reader.ts';
import { JPEG, PDF } from './samples.ts';

const PAGES = {
  tenants: 1,
  first_day: 1,
  last_day: 1,
  rent: 7,
  due_day: 2,
  last_day_on_time: 2,
  security_deposit: null,
};

const OLD_LEASE = {
  is_lease: true,
  tenants: [
    { name: 'Marcus Bell', email: 'marcus@example.com', phone: '(512) 555-0123' },
    { name: 'Priya Shah', email: null, phone: null },
  ],
  first_day: '2019-02-01',
  last_day: '2021-01-31',
  term_months: 24,
  rent: '1825.00',
  rent_in_words: null,
  due_day: 1,
  last_day_on_time: 5,
  security_deposit: '1795.00',
  pet_deposit: '300.00',
  home_street: '118 Cedar Bend, Unit B',
  home_zip: '78626-1234',
  notes: ['One dog is allowed.'],
  pages: PAGES,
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

const pdf: Picture = { bytes: PDF.slice().buffer, contentType: 'application/pdf' };
const photo: Picture = { bytes: JPEG.slice().buffer, contentType: 'image/jpeg' };

interface Setup {
  tokens?: number;
  pages?: Picture[];
}

/** What ypuf makes of an answer, and what it sent to get it. */
async function reading(answer: Record<string, unknown> = {}, { tokens = 1000, pages = [pdf] }: Setup = {}) {
  const sent: Anthropic.MessageCreateParams[] = [];
  const claude = new Anthropic({
    apiKey: 'a test key',
    maxRetries: 0,
    fetch: async (url, init) => {
      if (String(url).endsWith('/count_tokens')) return Response.json({ input_tokens: tokens });
      sent.push(JSON.parse(String(init?.body)));
      return Response.json({
        id: 'msg_1',
        type: 'message',
        role: 'assistant',
        model: 'claude-haiku-5-5',
        content: [{ type: 'text', text: JSON.stringify({ ...OLD_LEASE, ...answer }) }],
        stop_reason: 'end_turn',
        usage: { input_tokens: 10, output_tokens: 10 },
      });
    },
  });
  const read = await readLease(claude, images, { pages, leftOut: 0, today: '2026-12-25' });
  return { read, sent };
}

describe('reading a lease', () => {
  it('says what the form needs', async () => {
    expect((await reading()).read).toEqual({
      problem: null,
      tenants: OLD_LEASE.tenants,
      startsOn: '2019-02-01',
      endsOn: '2021-01-31',
      rent: '1825.00',
      dueDay: 1,
      graceDays: 4,
      deposit: '2095.00',
      petDeposit: '300.00',
      street: '118 Cedar Bend, Unit B',
      zip: '78626',
      notes: ['One dog is allowed.'],
      pages: { tenants: 1, startsOn: 1, endsOn: 1, rent: 7, dueDay: 2, graceDays: 2 },
      leftOut: 0,
      unsure: [],
    });
  });

  it('sends every photo of a page, in one question', async () => {
    const { sent } = await reading({}, { pages: [photo, photo, photo] });
    const content = sent[0]?.messages[0]?.content;
    const kinds = Array.isArray(content) ? content.map(({ type }) => type) : [];
    expect([sent.length, kinds]).toEqual([1, ['image', 'image', 'image', 'text']]);
  });

  it.each([
    ['a Social Security number', 'Marcus Bell, SSN 000-12-3456.'],
    ['a bank account', 'Rent goes to account 123456789012.'],
    ['a number with spaces', 'Card 4000 1234 5678 9010.'],
  ])('drops a note with %s, whatever the model was told', async (_what, note) => {
    expect((await reading({ notes: [note, 'One dog is allowed.'] })).read.notes).toEqual([
      'One dog is allowed.',
    ]);
  });

  it.each(['The rent went up to $1,825.00 on 2020-02-01.', 'Landlord pays water at 118 Cedar Bend, 78626.'])(
    'keeps a note like “%s”',
    async (note) => {
      expect((await reading({ notes: [note] })).read.notes).toEqual([note]);
    },
  );

  it.each([
    ['ends before it starts', { last_day: '2018-01-31' }, { endsOn: null, unsure: ['endsOn'] }],
    ['has no day like that', { first_day: '2019-02-30' }, { startsOn: null }],
    ['is due on a day that some months lack', { due_day: 31 }, { dueDay: null, graceDays: null }],
    ['is late before it’s due', { due_day: 10, last_day_on_time: 5 }, { graceDays: null }],
    ['has no pet deposit', { pet_deposit: null }, { deposit: '1795.00', petDeposit: null }],
    ['doesn’t say what the deposit is', { security_deposit: null }, { deposit: null, petDeposit: null }],
    ['has no deposit', { security_deposit: '0.00', pet_deposit: null }, { deposit: '0.00' }],
    ['has a rent that makes no sense', { rent: 'a lot' }, { rent: null }],
    [
      'has a wrong email',
      { tenants: [{ name: 'Ann', email: 'ann at home', phone: null }] },
      { tenants: [{ name: 'Ann', email: null, phone: null }] },
    ],
  ])('copes when the lease %s', async (_what, answer, expected) => {
    expect((await reading(answer)).read).toMatchObject(expected);
  });

  it('says which answers are a guess', async () => {
    expect((await reading({ unclear: ['rent', 'last_day_on_time'] })).read.unsure).toEqual([
      'rent',
      'graceDays',
    ]);
  });

  it.each([
    [
      'the rent in words is another one',
      { rent_in_words: 'one thousand seven hundred twenty-five dollars' },
      ['rent'],
    ],
    [
      'the rent in words is the same',
      { rent_in_words: 'One Thousand Eight Hundred Twenty-Five Dollars' },
      [],
    ],
    ['the term is longer than its dates', { term_months: 36 }, ['endsOn']],
    ['the term is as long as its dates', { term_months: 24 }, []],
    ['the term is a few days off', { first_day: '2019-02-03' }, []],
    ['it doesn’t say how long the term is', { term_months: null }, []],
  ])('compares what the lease says twice: %s', async (_what, answer, expected) => {
    expect((await reading(answer)).read.unsure).toEqual(expected);
  });

  it('makes nothing of an empty form', async () => {
    expect((await reading({ is_lease: false })).read).toMatchObject({ problem: 'unreadable', tenants: [] });
  });

  it('doesn’t send a lease that would cost too much', async () => {
    const { read, sent } = await reading({}, { tokens: 100_001 });
    expect([read.problem, sent]).toEqual(['too_long', []]);
  });
});
