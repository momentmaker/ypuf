import { afterEach, describe, expect, it } from 'vitest';
import { chooseLanguage, plural, say, sayLines, speak, t } from '../../src/shared/translate.ts';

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
    'Mark as {0}': '标记为{0*}',
    'Invite {0} to {1} as {2}': '邀请 {0} 加入 {1}，角色是{2*}',
    manager: '管理者',
    Home: '首页',
    paid: '已付',
    'Email “{0}” to {1}': '把“{0}”发邮件给 {1}',
    '{0}, Unit {1}': '{0} {1} 单元',
    'Unit {0}:': '{0} 单元：',
    'Rent from {0}': '{0} 的房租',
    '{0} house': '{0} 处房子',
    'This bill is already paid.': '这张账单已经付过了。',
  };

  it.each([
    ['This bill is already paid.', '这张账单已经付过了。'],
    ['Add bill HOA dues, due 2027-01-05', '添加账单“HOA dues”，2027-01-05 到期'],
    ['Mark as paid', '标记为已付'],
    ['Something nobody translated', 'Something nobody translated'],
    ['12 houses', '12 处房子'],
    ['Oakline house', 'Oakline house'],
    ['Fourth Street, Unit A', 'Fourth Street A 单元'],
    ['Invite a@example.com to Home as manager', '邀请 a@example.com 加入 Home，角色是管理者'],
    ['Juniper 4', 'Juniper 4'],
    ['Marlin 3', 'Marlin 3'],
    ['January 31', '1月31日'],
    ['Jan 31, 2027', '2027年1月31日'],
    ['Email “Rent for Oak St, Unit A” to dana', '把“Rent for Oak St, Unit A”发邮件给 dana'],
  ])('turn “%s” into “%s”', (english, chinese) => {
    speak({ locale: 'zh-CN', words: {}, fromServer });
    expect(say(english)).toBe(chinese);
  });

  it('are not taken for a short phrase from a page', () => {
    // #given
    const words = { '{0} from {1}': '{1} 的 {0}' };
    speak({ locale: 'zh-CN', words, fromServer: {} });
    // #then
    expect(say('A note from Dana')).toBe('A note from Dana');
  });

  it('can be a few lines, each with a few parts', () => {
    speak({ locale: 'zh-CN', words: {}, fromServer });
    expect(sayLines('This bill is already paid.\n• Oak St: Unit B: Rent from Priya')).toBe(
      '这张账单已经付过了。\n• Oak St: B 单元：Priya 的房租',
    );
  });

  it('never let one sentence run into the next', () => {
    // #given
    const lines = {
      '{0} of that is depreciation.': '其中折旧 {0}。',
      'Your sheet is filled in: {0} in rent.': '表格填好了：房租 {0}。',
    };
    speak({ locale: 'zh-CN', words: {}, fromServer: lines });
    // #then
    expect(sayLines('Your sheet is filled in: $5 in rent. $2 of that is depreciation.')).toBe(
      '表格填好了：房租 $5。其中折旧 $2。',
    );
  });

  it.each([
    ['freeze warnings and visits', '寒潮提醒和上门通知'],
    ['rent reminders, 3 days late and visits', '逾期 3 天的提醒和上门通知'],
    ['visits, freeze warnings, and visits', '上门通知、寒潮提醒和上门通知'],
    ['53° and 54°', '53°和54°'],
    ['Smith and Sons', 'Smith and Sons'],
  ])('make “%s” a list: “%s”', (english, chinese) => {
    // #given
    const items = {
      and: '和',
      visits: '上门通知',
      'freeze warnings': '寒潮提醒',
      'rent reminders, {0} days late': '逾期 {0} 天的提醒',
    };
    speak({ locale: 'zh-CN', words: {}, fromServer: items });
    // #then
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
