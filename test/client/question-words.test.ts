import { describe, expect, it } from 'vitest';
import type { Offer } from '../../src/shared/habits.ts';
import type { Asked, HomeProperty, PageNeed } from '../../src/shared/home.ts';
import { questionWords } from '../../src/shared/question-words.ts';
import type { AskedAt, Question } from '../../src/shared/questions.ts';
import { writeIn } from '../../src/shared/translate.ts';
import { zh } from '../../src/shared/zh.ts';

const TODAY = '2026-12-26';
const at = (nickname: string, need: Asked, role: HomeProperty['role'] = 'admin'): AskedAt => ({
  need,
  home: { id: nickname, nickname, street: nickname, role } as HomeProperty,
});
const page = (kind: PageNeed['kind'], more: Partial<PageNeed> = {}): Asked => ({
  kind,
  id: 'p',
  recordId: 'p',
  title: 'Something',
  amount: null,
  due: null,
  since: null,
  waitsUntil: null,
  ...more,
});
const bill = (amount: string | null, title = 'Property tax'): Asked => ({
  kind: 'bill',
  id: 'b',
  title,
  amount,
  estimate: amount === null ? '9400.00' : null,
  due: '2027-01-02',
  category: 'taxes',
  isAdded: false,
  waitsUntil: null,
});
const receipt = (title: string, amount: string): Asked => ({
  kind: 'receipt',
  id: title,
  title,
  amount,
  due: null,
  spentOn: '2026-08-09',
  waitsUntil: null,
});
const request = (title: string): Asked => ({
  kind: 'request',
  id: title,
  title,
  amount: null,
  due: '2027-01-02T00:00:00Z',
  agent: 'Claude',
  waitsUntil: null,
});
const reminder = (phones: { name: string; phone: string }[], lastSentAt: string | null = null) => ({
  phones,
  body: 'Hi Priya',
  lastSentAt,
});
const offer = (title: string, what: Offer): Asked => ({
  kind: 'offer',
  id: 'o',
  title,
  amount: null,
  due: null,
  offer: what,
  waitsUntil: null,
});
const PRIYA = [{ name: 'Priya Shah', phone: '512-555-0101' }];
const late = { due: '2026-12-14', amount: '745.00', who: ['Priya'], unit: 'B' };

describe('how ypuf asks', () => {
  it.each<[Question, string, string]>([
    [
      [at('Fourth Street', page('rent', { ...late, reminder: reminder(PRIYA) }))],
      'Priya is 12 days late.',
      '$745.00 for Fourth Street, Unit B. A text is ready.',
    ],
    [
      [at('Oak', page('rent', { ...late, who: ['Dana', 'Lee'], unit: null, reminder: reminder([]) }))],
      'Dana and Lee are 12 days late.',
      '$745.00 for Oak.',
    ],
    [
      [at('Oak', page('rent', { ...late, unit: null, reminder: reminder(PRIYA, '2026-12-20T18:00:00Z') }))],
      'Priya is 12 days late.',
      '$745.00 for Oak. You reminded them Dec 20. Another text is ready.',
    ],
    [[at('Oak', bill('6214.80'))], 'Property tax, by January 2.', '$6,214.80 for Oak.'],
    [
      [at('Oak', bill(null))],
      'Property tax, by January 2.',
      'About $9,400 for Oak. Type in the amount once the bill is here.',
    ],
    [
      [at('Oak', bill('6000.00')), at('Elm', bill('4000.50'))],
      'Property tax for 2 homes, by January 2.',
      '$10,000.50 in all.',
    ],
    [
      [at('Oak', bill(null)), at('Elm', bill(null))],
      'Property tax for 2 homes, by January 2.',
      'About $18,800 in all. Type in each amount once the bills are here.',
    ],
    [
      [at('Oak', receipt('New AC', '7850.00'))],
      'Where’s the receipt for “New AC”?',
      '$7,850.00, spent Aug 9 at Oak.',
    ],
    [
      [at('Oak', receipt('New AC', '7850.00')), at('Elm', receipt('Roof', '9000.00'))],
      'Two receipts are missing.',
      '$16,850.00 in all. They count at tax time.',
    ],
    [
      [at('Oak', page('deadline', { about: 'deposit', due: '2027-01-02', amount: '1450.00', who: ['Tom'] }))],
      'Tom gets $1,450.00 back, by January 2.',
      'Or say what you keep, and why. Oak.',
    ],
    [
      [at('Oak', page('deadline', { about: 'rekey', due: '2027-01-02', who: ['Mia'], unit: 'C' }))],
      'Change the locks, by January 2.',
      'Mia just moved in at Oak, Unit C.',
    ],
    [
      [at('Oak', page('deadline', { about: 'lease_end', due: '2027-02-12', who: ['Dana', 'Lee'] }))],
      'The lease with Dana and Lee ends February 12.',
      'What should the new rent be? Oak.',
    ],
    [
      [
        at('Oak', page('deadline', { about: 'lease_end', due: '2027-02-12', who: ['Dana', 'Lee'] })),
        at('Elm', page('deadline', { about: 'lease_end', due: '2027-02-28', who: ['Grace'] })),
      ],
      'Two leases end soon.',
      'Oak on February 12 and Elm on February 28.',
    ],
    [
      [at('Oak', page('deadline', { about: 'notice', due: '2026-12-26', who: ['Marcus'] }))],
      'Marcus had until December 26.',
      'Are they out? Oak.',
    ],
    [
      [at('Oak', page('repair', { title: 'Water under the sink, Unit B', since: '2026-12-25' }))],
      'Water under the sink, Unit B.',
      'Reported Dec 25. Oak.',
    ],
    [
      [at('Oak', page('signing', { title: 'Your turn to sign the pet agreement', since: '2026-12-25' }))],
      'Your turn to sign the pet agreement.',
      'Oak, since Dec 25.',
    ],
    [
      [at('Oak', page('application', { title: 'Nora Whitfield applied', due: '2027-01-02' }))],
      'Nora Whitfield applied.',
      'For Oak. Answer by January 2.',
    ],
    [
      [
        at('Oak', page('application', { title: 'Nora Whitfield applied', due: '2027-01-02' })),
        at('Oak', page('application', { title: 'Ben Cole applied', due: '2027-01-04' })),
      ],
      'Two people want Oak.',
      'Answer the first by January 2.',
    ],
    [
      [
        at('Oak', page('application', { title: 'Nora Whitfield applied', due: '2027-01-02', unit: 'C' })),
        at('Oak', page('application', { title: 'Ben Cole applied', due: '2027-01-04', unit: 'C' })),
      ],
      'Two people want Oak, Unit C.',
      'Answer the first by January 2.',
    ],
    [[at('Oak', request('Delete the bill HOA'))], 'Claude asks for your yes.', 'Delete the bill HOA. Oak.'],
    [
      [at('Oak', request('Delete the bill HOA')), at('Elm', request('Send “Rent”'))],
      'Claude has two questions.',
      'The first one: Delete the bill HOA.',
    ],
    [[at('Oak', page('message', { title: 'Rent' }))], 'A message is ready to send.', '“Rent”, for Oak.'],
    [
      [at('Oak', page('message', { title: 'Rent' })), at('Elm', page('message', { title: 'Visit' }))],
      'Two messages are ready to send.',
      '“Rent” for Oak and “Visit” for Elm.',
    ],
    [
      [at('Oak', page('protest', { title: 'File a tax protest', amount: '890.00', due: '2027-01-02' }))],
      'File a tax protest, by January 2.',
      'Worth about $890 a year. Oak.',
    ],
    [
      [at('Oak', page('equipment', { title: 'Smoke alarm: time for a new one' }))],
      'Smoke alarm: time for a new one.',
      'Oak.',
    ],
    [
      [at('Oak', offer('HOA dues', { kind: 'bill', everyMonths: 1 }))],
      'HOA dues: paid on the day, three times.',
      'Should ypuf write it down by itself from now on? It never moves money.',
    ],
    [
      [at('Oak', offer('', { kind: 'reminders', days: 5 }))],
      'You wrote to late tenants three times.',
      'Should ypuf email them from now on, 5 days after rent was due?',
    ],
    [
      [
        at(
          'Oak',
          offer('Green Thumb', { kind: 'store', category: 'cleaning_maintenance', name: 'Yard guy' }),
        ),
      ],
      'You filed Green Thumb the same way three times.',
      'Should ypuf file the next one by itself? Yard guy, Oak.',
    ],
  ])('says it in one sentence, and what matters in another: %#', (question, title, about) => {
    const words = questionWords(question, TODAY);
    expect([words.title, words.about]).toEqual([title, about]);
  });

  it('shows the words of a text that is ready to go', () => {
    const [ready, none] = [reminder(PRIYA), reminder([])].map(
      (one) => questionWords([at('Oak', page('rent', { ...late, reminder: one }))], TODAY).draft,
    );
    expect([ready, none]).toEqual([{ to: 'Priya', words: 'Hi Priya' }, null]);
  });

  it('has no text for somebody who may only look', () => {
    const rent = page('rent', { ...late, reminder: reminder(PRIYA) });
    const { about, draft } = questionWords([at('Oak', rent, 'viewer')], TODAY);
    expect([about, draft]).toEqual(['$745.00 for Oak, Unit B.', null]);
  });
});

describe('a report that a tenant tapped', () => {
  it('is in the language of the owner, with its unit', () => {
    const need = page('repair', { title: 'There’s no hot water, Unit B' });
    const { title } = writeIn(zh, () => questionWords([at('Oak', need)], TODAY));
    expect(title).toBe('没有热水，B 单元。');
  });
});
