import { describe, expect, it } from 'vitest';
import { tellApart } from '../../src/client/cluster-names.ts';
import type { Cluster } from '../../src/shared/records.ts';

const cluster = (id: string, name: string, sharedBy: string | null = null): Cluster => ({
  id,
  name,
  role: 'admin',
  sharedBy,
});

const namesOf = (clusters: Cluster[]) => tellApart(clusters).map(({ name }) => name);

describe('clusters with the same name', () => {
  it('say who shares them', () => {
    // #given
    const mine = cluster('mine', 'My rentals');
    const theirs = cluster('theirs', 'My rentals', 'Kim Tran');

    // #when
    const names = namesOf([mine, theirs]);

    // #then
    expect(names).toEqual(['My rentals', 'My rentals, Kim Tran']);
  });

  it('keep their names when nobody could mix them up', () => {
    // #given
    const mine = cluster('mine', 'My rentals');
    const theirs = cluster('theirs', 'Kim’s homes', 'Kim Tran');

    // #when
    const names = namesOf([mine, theirs]);

    // #then
    expect(names).toEqual(['My rentals', 'Kim’s homes']);
  });

  it('keep their names when somebody made two of their own', () => {
    // #when
    const names = namesOf([cluster('one', 'Lake'), cluster('two', 'Lake')]);

    // #then
    expect(names).toEqual(['Lake', 'Lake']);
  });
});
