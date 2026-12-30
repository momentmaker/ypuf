import { describe, expect, it } from 'vitest';
import { BROKEN_THINGS, reportOf } from '../../src/client/broken.ts';
import { repairThing } from '../../src/client/pictures.ts';
import { zh } from '../../src/shared/zh.ts';

const troubles = BROKEN_THINGS.flatMap((thing) => thing.troubles.map((trouble) => ({ thing, trouble })));
const [sink] = BROKEN_THINGS;

describe('what a tenant can tap', () => {
  it('reaches an owner who reads Chinese in Chinese', () => {
    const missing = troubles.map(({ trouble }) => trouble.title).filter((title) => !zh.fromServer[title]);
    expect(missing).toEqual([]);
  });

  it('never leaves the owner with a picture that says nothing', () => {
    expect(troubles.filter(({ trouble }) => repairThing(trouble) === 'toolbox')).toEqual([]);
  });

  it('has a sentence of its own for each trouble', () => {
    expect(new Set(troubles.map(({ trouble }) => trouble.title)).size).toBe(troubles.length);
  });
});

describe('what the owner reads', () => {
  it('is what they tapped', () => {
    const leak = sink?.troubles[0] ?? null;
    expect(reportOf({ thing: sink ?? null, trouble: leak, typed: '' })).toEqual({
      title: 'The sink leaks',
      job: 'faucet_sink',
    });
  });

  it('is what they typed about the thing they tapped', () => {
    expect(reportOf({ thing: sink ?? null, trouble: null, typed: ' it smells ' })).toEqual({
      title: 'Sink: it smells',
      job: 'faucet_sink',
    });
  });

  it('is only what they typed when no picture fit', () => {
    expect(reportOf({ thing: null, trouble: null, typed: 'The stairs squeak' })).toEqual({
      title: 'The stairs squeak',
    });
  });
});
