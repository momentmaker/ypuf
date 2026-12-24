import { describe, expect, it } from 'vitest';
import { placeName, safePath, safeReturn } from '../../src/client/links.ts';

describe('safePath', () => {
  it.each(['/', '/expenses?add', '/properties/abc#bills'])('keeps %s, which is on this site', (path) => {
    expect(safePath(path)).toBe(path);
  });

  it.each([
    null,
    '',
    'expenses',
    '//evil.example',
    '/\\evil.example',
    '/\t/evil.example',
    'https://evil.example',
    'javascript:alert(1)',
  ])('goes home instead of %j', (path) => {
    expect(safePath(path)).toBe('/');
  });
});

const HERE = 'https://ypuf.com/sign-in';

describe('safeReturn', () => {
  it('goes on to the next step here when an agent sent the person to sign in', () => {
    expect(safeReturn('/connect?client_id=1&sig=2', HERE)).toBe('https://ypuf.com/connect?client_id=1&sig=2');
  });

  it.each([
    'https://claude.ai/callback?code=1',
    'http://127.0.0.1:43210/callback',
    'cursor://oauth/callback',
  ])('lets a person go back to %s', (url) => {
    expect(safeReturn(url, HERE)).toBe(url);
  });

  it.each([
    undefined,
    '',
    'javascript:alert(1)',
    'JavaScript:alert(1)',
    ' javascript:alert(1)',
    'java\nscript:alert(1)',
    'data:text/html,hi',
    'blob:https://ypuf.com/1',
    'vbscript:x',
  ])('refuses %j', (url) => {
    expect(() => safeReturn(url, HERE)).toThrow('Start again there');
  });
});

describe('placeName', () => {
  it('names the website an agent came from', () => {
    expect(placeName('https://claude.ai/api/mcp/callback')).toBe('claude.ai');
  });

  it.each(['http://localhost:1234/cb', 'http://127.0.0.1:1234/cb', 'http://[::1]:1234/cb'])(
    'calls %s an app on this computer',
    (url) => {
      expect(placeName(url)).toBe('an app on this computer');
    },
  );

  it('calls a private address scheme an app on this device', () => {
    expect(placeName('cursor://oauth/callback')).toBe('an app on this device');
  });

  it.each([null, 'nonsense'])('says nothing about %j', (url) => {
    expect(placeName(url)).toBeNull();
  });
});
