import { afterEach, describe, expect, it } from 'vitest';
import { chooseLanguage, plural, say, speak, t } from '../../src/shared/translate.ts';

afterEach(() => speak(null));

describe('words on the page', () => {
  it('are the English in the code until there is a dictionary', () => {
    expect(t`${3} homes need ${'you'}`).toBe('3 homes need you');
  });

  it('come from the dictionary, in its own order', () => {
    // #given
    speak({ locale: 'zh-CN', words: { '{0} homes need {1}': '{1}有 {0} 处房子要管' }, fromServer: {} });
    // #then
    expect(t`${3} homes need ${'you'}`).toBe('你有 3 处房子要管'.replace('你', 'you'));
  });

  it('stay English where the dictionary has nothing', () => {
    speak({ locale: 'zh-CN', words: {}, fromServer: {} });
    expect(t`Save`).toBe('Save');
  });

  it('never mistake what a person typed for a place to fill in', () => {
    speak({ locale: 'zh-CN', words: { 'Hello {0}, {1}': '{1}，{0}你好' }, fromServer: {} });
    expect(t`Hello ${'{1}'}, ${'Sam'}`).toBe('Sam，{1}你好');
  });
});

describe('counting', () => {
  it('uses the English plural', () => {
    expect([plural(1, 'bill'), plural(2, 'bill'), plural(2, 'property', 'properties')]).toEqual([
      '1 bill',
      '2 bills',
      '2 properties',
    ]);
  });

  it('uses the dictionary’s one form for every number', () => {
    speak({ locale: 'zh-CN', words: { '{0} bill': '{0} 张账单' }, fromServer: {} });
    expect([plural(1, 'bill'), plural(2, 'bill')]).toEqual(['1 张账单', '2 张账单']);
  });
});

describe('words that the server wrote in English', () => {
  const fromServer = {
    'Add bill {0}, due {1}': '添加账单“{0}”，{1} 到期',
    'Mark as {0}': '标记为{0}',
    paid: '已付',
    'This bill is already paid.': '这张账单已经付过了。',
  };

  it.each([
    ['This bill is already paid.', '这张账单已经付过了。'],
    ['Add bill HOA dues, due 2027-01-05', '添加账单“HOA dues”，2027-01-05 到期'],
    ['Mark as paid', '标记为已付'],
    ['Something nobody translated', 'Something nobody translated'],
  ])('turn “%s” into “%s”', (english, chinese) => {
    speak({ locale: 'zh-CN', words: {}, fromServer });
    expect(say(english)).toBe(chinese);
  });

  it('stay as they are in English', () => {
    expect(say('Mark as paid')).toBe('Mark as paid');
  });
});

describe('which language a visitor gets', () => {
  it.each<[string, string | null, string[], string]>([
    ['Chinese for a Chinese browser', null, ['zh-CN', 'en-US'], 'zh'],
    ['Chinese for one from Taiwan, too', null, ['zh-TW'], 'zh'],
    ['the first language that ypuf knows', null, ['fr-FR', 'zh-Hans', 'en'], 'zh'],
    ['English for a browser that puts it first', null, ['en-US', 'zh-CN'], 'en'],
    ['English when ypuf knows none of them', null, ['fr-FR'], 'en'],
    ['what they chose, whatever the browser says', 'en', ['zh-CN'], 'en'],
    ['the browser’s when what is kept makes no sense', 'xx', ['zh-CN'], 'zh'],
  ])('is %s', (_what, chosen, browser, language) => {
    expect(chooseLanguage(chosen, browser)).toBe(language);
  });
});
