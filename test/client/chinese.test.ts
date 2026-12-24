import { describe, expect, it } from 'vitest';
import { zh } from '../../src/shared/zh.ts';
import { errorsIn, keysIn } from './translatable.ts';

const files = import.meta.glob<string>(
  ['../../src/{client,shared}/**/*.{ts,tsx}', '!**/zh.ts', '!**/translate.ts', '!**/rich.tsx'],
  { query: '?raw', import: 'default', eager: true },
);
const server = import.meta.glob<string>('../../src/server/**/*.ts', {
  query: '?raw',
  import: 'default',
  eager: true,
});

const LETTERS = /[A-Za-z]{2}/;
const used = new Set(Object.values(files).flatMap(keysIn));
const placesIn = (text: string): Set<string> => new Set(text.match(/\{\d+\}/g));

describe('the Chinese dictionary', () => {
  it('has everything the pages say', () => {
    const missing = [...used].filter((key) => LETTERS.test(key) && zh.words[key] === undefined);
    expect(missing).toEqual([]);
  });

  it('has nothing that the pages no longer say', () => {
    expect(Object.keys(zh.words).filter((key) => !used.has(key))).toEqual([]);
  });

  it('has every error that the server may answer with', () => {
    const errors = Object.values(server)
      .flatMap(errorsIn)
      .filter((error) => LETTERS.test(error));
    const isKnown = (error: string) => zh.fromServer[error] !== undefined || zh.words[error] !== undefined;
    expect(errors.filter((error) => !isKnown(error))).toEqual([]);
  });

  it('fills in only what the English has', () => {
    const invented = Object.entries({ ...zh.words, ...zh.fromServer }).filter(([key, words]) =>
      [...placesIn(words)].some((place) => !placesIn(key).has(place)),
    );
    expect(invented).toEqual([]);
  });
});
