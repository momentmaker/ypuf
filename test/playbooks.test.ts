import { describe, expect, it } from 'vitest';
import { playbooks, USUAL_PLAYBOOK } from '../src/server/playbooks.ts';
import { parsePlaybook } from '../src/shared/playbook.ts';

const GOOD = `---
title: My site
summary: A local board.
start: https://example.com/post
checked: 2026-12-24
---

## What you need

- Rent

## Rules

- One post for each home
  and never two

## Steps

1. Sign in.
2. Fill it in.

## Ask the owner

- Is it right?

## Stop when

- It asks for a card

## Sources

- https://example.com/rules
`;

describe('the playbooks that come with ypuf', () => {
  it('has Zillow, HotPads, and one for any other site', () => {
    expect([...playbooks.keys()].toSorted()).toEqual(['anywhere', 'hotpads', 'zillow']);
  });

  it('has the one that is used when nobody chose', () => {
    expect(playbooks.has(USUAL_PLAYBOOK)).toBe(true);
  });

  it.each([...playbooks])('%s stops at a CAPTCHA', (_id, { stop }) => {
    expect(stop.join(' ')).toContain('CAPTCHA');
  });

  it.each([...playbooks].filter(([id]) => id !== 'anywhere'))(
    '%s says where its facts come from',
    (_id, { sources }) => {
      expect(sources.length).toBeGreaterThan(0);
    },
  );
});

describe('reading a playbook', () => {
  it('turns each section into a list', () => {
    expect(parsePlaybook('my-site', GOOD)).toEqual({
      id: 'my-site',
      title: 'My site',
      summary: 'A local board.',
      start: 'https://example.com/post',
      checked: '2026-12-24',
      needs: ['Rent'],
      rules: ['One post for each home and never two'],
      steps: ['Sign in.', 'Fill it in.'],
      ask: ['Is it right?'],
      stop: ['It asks for a card'],
      sources: ['https://example.com/rules'],
    });
  });

  it('reads a file saved on Windows', () => {
    expect(parsePlaybook('my-site', GOOD.replaceAll('\n', '\r\n')).title).toBe('My site');
  });

  it('does without a place to begin and without sources', () => {
    // #given
    const short = GOOD.replace(/start: .+\n/, '').replace(/## Sources[\s\S]+$/, '');
    // #when
    const playbook = parsePlaybook('my-site', short);
    // #then
    expect(playbook).toMatchObject({ start: null, sources: [] });
  });

  it.each([
    ['no opening lines', GOOD.replace(/^---[\s\S]+?---\n/, ''), 'It has to start with'],
    ['a line it does not know at the top', GOOD.replace('summary:', 'about:'), 'about'],
    ['a line without a name at the top', GOOD.replace('title: My site', 'My site'), `Can't read "My site"`],
    ['a missing section', GOOD.replace(/## Stop when[\s\S]+?(?=## Sources)/, ''), 'stop'],
    ['an empty section', GOOD.replace('- It asks for a card\n', ''), 'stop'],
    ['a section it does not know', GOOD.replace('## Rules', '## Tips'), `"Tips" isn't one of its sections`],
    ['a section that is there twice', GOOD.replace('## Rules', '## What you need'), 'is there twice'],
    ['steps that skip a number', GOOD.replace('2. Fill', '3. Fill'), `Can't read "3. Fill it in."`],
    ['text outside a list', GOOD.replace('- Rent', 'Rent'), `Can't read "Rent"`],
    ['a link that is not secure', GOOD.replace('https://example.com/rules', 'http://example.com'), 'sources'],
    ['a day that does not exist', GOOD.replace('2026-12-24', '2026-02-30'), 'checked'],
  ])('refuses %s, and names the file', (_what, markdown, message) => {
    const read = () => parsePlaybook('my-site', markdown);
    expect(read).toThrow(message);
    expect(read).toThrow('playbooks/my-site.md');
  });
});
