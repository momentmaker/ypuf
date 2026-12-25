import { env } from 'cloudflare:workers';
import { beforeEach, describe, expect, it } from 'vitest';
import { checkAddress } from '../../src/server/taxes/public-check.ts';
import { type Browser, browser } from '../browser.ts';
import { errorCode } from '../support.ts';
import { CREEK_HOUSE, HOME, seedCounty } from './homes.ts';

beforeEach(() => seedCounty({ homesteads: ['R900000'] }));

const ask = (visitor: Browser, question: unknown) =>
  visitor.fetch('/api/check', {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify(question),
  });

const check = (question: unknown, now = new Date('2026-05-01T12:00:00Z')) =>
  checkAddress(env.COUNTIES ?? null, question, now);

describe('checking an address without an account', () => {
  it("answers with the county's value next to similar homes", async () => {
    // #when
    const response = await ask(browser(), { street: '100 Test Creek Dr', zip: '78664' });
    // #then
    expect(await response.json()).toMatchObject({
      kind: 'answer',
      answer: {
        home: { marketValue: 400_000 },
        opinion: 360_000,
        range: [352_000, 368_000],
        comparedWith: 5,
      },
    });
  });

  it('says nothing about homesteads, caps, or the neighbors', async () => {
    // #when
    const text = await (await ask(browser(), { street: '100 Test Creek Dr', zip: '78664' })).text();
    // #then
    expect(['omestead', 'appraised', 'R900001', '110 TEST'].filter((word) => text.includes(word))).toEqual(
      [],
    );
  });

  it('says nothing about a county that is only half loaded', async () => {
    // #given
    await seedCounty({ homes: [HOME], roll: { county: 'travis' } });
    await env.COUNTIES?.prepare("DELETE FROM rolls WHERE county = 'williamson'").run();
    // #when
    const result = await check({ street: '100 Test Creek Dr', zip: '78664' });
    // #then
    expect(result.kind).not.toBe('answer');
  });

  it('asks which home it is when it has no ZIP code to go by', async () => {
    // #when
    const result = await check({ street: '100 Test Creek Dr' });
    // #then
    expect(result).toMatchObject({ kind: 'choose', homes: [{ account: 'R900000' }] });
  });

  it('answers for the home the visitor picks', async () => {
    // #when
    const result = await check({ county: 'williamson', account: 'R900000' });
    // #then
    expect(result).toMatchObject({ kind: 'answer', answer: { home: { address: CREEK_HOUSE.address } } });
  });

  it('knows whether there is still time this year', async () => {
    // #when
    const result = await check(
      { county: 'williamson', account: 'R900000' },
      new Date('2026-12-24T12:00:00Z'),
    );
    // #then
    expect(result).toMatchObject({
      answer: { season: { isOpen: false }, nextSeason: { deadline: '2027-05-17' } },
    });
  });

  it('says so when no home is at that address', async () => {
    expect(await check({ street: '1 Nowhere Ln', zip: '78664' })).toEqual({ kind: 'not_found' });
  });

  it('says so when this install has no county data', async () => {
    expect(await checkAddress(null, { street: '100 Test Creek Dr' }, new Date())).toEqual({
      kind: 'no_data',
    });
  });

  it.each([{}, { street: '' }, { street: 'x'.repeat(201) }, { county: 'hays', account: '1' }])(
    'refuses %j',
    async (question) => {
      expect(await errorCode(check(question))).toBe('invalid_input');
    },
  );

  it('counts each visitor on their own, and stops the one who asks too much', async () => {
    // #given
    const asked = new Set<string>();
    const oncePerVisitor = {
      limit: async ({ key }: RateLimitOptions) => ({ success: asked.size < asked.add(key).size }),
    };
    const [eager, other] = [browser({ CHECKS: oncePerVisitor }), browser({ CHECKS: oncePerVisitor })];
    await ask(eager, { street: '1 Nowhere Ln' });
    // #when
    const [again, first] = [
      await ask(eager, { street: '1 Nowhere Ln' }),
      await ask(other, { street: '1 Nowhere Ln' }),
    ];
    // #then
    expect([again.status, first.status]).toEqual([429, 200]);
  });
});
