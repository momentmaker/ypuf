import type { House } from '../../shared/house.ts';

/** Everything in the sample is made up. */
export interface SampleHome {
  id: string;
  name: string;
  house: House;
  /** The answer, in one sentence. */
  sentence: string;
  /** The same while it needs somebody. */
  asking: string;
  /** What it made this year. */
  year: string;
}

export const HOMES: SampleHome[] = [
  {
    id: 'fourth',
    name: 'Fourth Street',
    house: { style: 'fourplex', walls: '#d9c7a5', roof: '#3f5c4b', door: '#c99a2e', trees: 'oak' },
    sentence: 'Elena has paid. Priya and Marcus are late, and Unit C is empty.',
    asking: 'Priya is late, and two people want Unit C.',
    year: '$31,480',
  },
  {
    id: 'cedar',
    name: 'Cedar townhouse',
    house: {
      style: 'townhouse',
      walls: '#a9574a',
      roof: '#38404d',
      door: '#21486b',
      trees: 'cypress',
      siding: 'brick',
    },
    sentence: 'All good. The new water heater goes in on Tuesday.',
    asking: 'Grace signed for the dog. Now it’s your turn.',
    year: '$9,115',
  },
  {
    id: 'oakline',
    name: 'Oakline house',
    house: {
      style: 'bungalow',
      walls: '#dfe6e2',
      roof: '#4a5560',
      door: '#b4532a',
      trees: 'oak',
      hasFence: true,
    },
    sentence: 'All good. Rent is paid, and the lease ends February 12.',
    asking: 'Rent is paid. One question about the yard guy.',
    year: '$1,826',
  },
];

export interface Ask {
  id: string;
  home: string;
  title: string;
  about: string;
  /** Words that are ready to go out. */
  draft?: { to: string; words: string };
  main: string;
  done: string;
  others: { label: string; done: string }[];
}

export const ASKS: Ask[] = [
  {
    id: 'priya',
    home: 'fourth',
    title: 'Priya is 12 days late.',
    about: '$745.00 for Unit B. A text is ready.',
    draft: {
      to: 'Priya Shah',
      words:
        'Hi Priya, $745.00 of the December rent for Unit B is still open. Could you send it today? Thank you, Sam',
    },
    main: 'Send the text',
    done: 'Sent to Priya',
    others: [
      { label: 'It’s paid', done: 'Paid. It’s in the books' },
      { label: 'Tomorrow', done: 'Back tomorrow' },
    ],
  },
  {
    id: 'grace',
    home: 'cedar',
    title: 'Grace signed for the dog.',
    about: 'The pet agreement is final once you sign it, too. It adds $25.00 a month and a $300.00 deposit.',
    main: 'Sign it',
    done: 'Signed. Grace has a copy',
    others: [
      { label: 'Read it first', done: 'You read it, and signed' },
      { label: 'Tomorrow', done: 'Back tomorrow' },
    ],
  },
  {
    id: 'nora',
    home: 'fourth',
    title: 'Two people want Unit C.',
    about:
      'Nora Whitfield was first, and makes 3.4 times the rent. Your own rules ask for 3. Texas wants an answer by January 2.',
    main: 'Look at both',
    done: 'You looked at both',
    others: [{ label: 'Tomorrow', done: 'Back tomorrow' }],
  },
  {
    id: 'lawn',
    home: 'oakline',
    title: 'The yard guy again.',
    about:
      'Green Thumb, $95.00. You filed the last three the same way. Should ypuf do it by itself from now on?',
    main: 'Yes, from now on',
    done: 'ypuf files Green Thumb from now on',
    others: [{ label: 'Keep asking', done: 'Filed. It asks again next time' }],
  },
];

export interface Line {
  what: string;
  about: string;
  amount?: string;
}

export const DID: Line[] = [
  {
    what: 'Rent from Grace Lindgren',
    about: 'Cedar townhouse. Found in your bank file',
    amount: '$2,195.00',
  },
  {
    what: 'Rent from Elena Cruz',
    about: 'Fourth Street, Unit D. Found in your bank file',
    amount: '$1,525.00',
  },
  {
    what: 'The mortgage for Oakline',
    about: 'Split into interest, principal, and escrow',
    amount: '$1,074.55',
  },
  { what: 'Looked at the weather', about: 'No hard freeze in the next seven days' },
  { what: 'Saved a copy of everything', about: 'To your own storage, Sunday at 3 AM' },
];

export const LATER: Line[] = [
  { what: 'Marcus, 9 days late', about: 'You texted yesterday. Back on Monday if it’s still open' },
  {
    what: 'A new rent for Dana and Lee',
    about: 'Their lease ends February 12. Back on January 4, with what others ask',
  },
  { what: 'Insurance for Oakline', about: 'Due January 14. Back on January 7', amount: '$2,580.00' },
  {
    what: 'Property tax for all three',
    about: 'Due January 31. Back when the bills are out',
    amount: 'About $24,900',
  },
  {
    what: 'Tom’s deposit',
    about: 'Due back by January 13. Back tomorrow, with a letter',
    amount: '$1,450.00',
  },
  { what: 'One missing receipt', about: 'The new AC. Back before tax time', amount: '$7,850.00' },
];

export interface Habit {
  id: string;
  what: string;
  last: string;
  isOn: boolean;
}

export const HABITS: Habit[] = [
  { id: 'rent', what: 'Finds rent in your bank file', last: 'Two on December 23', isOn: true },
  { id: 'mortgage', what: 'Splits each mortgage payment', last: 'Oakline, December 5', isOn: true },
  { id: 'bills', what: 'Puts the next bill on your list', last: 'Insurance, December 14', isOn: true },
  { id: 'signing', what: 'Reminds whoever hasn’t signed, once', last: 'Grace, December 24', isOn: true },
  { id: 'freeze', what: 'Tells tenants about a hard freeze', last: 'Not this winter yet', isOn: true },
  { id: 'late', what: 'Writes to tenants who are 3 days late', last: 'You send these yourself', isOn: false },
];

export const LAWN: Habit = {
  id: 'lawn',
  what: 'Files Green Thumb under Yard guy',
  last: 'Oakline, today',
  isOn: true,
};

export interface Fold {
  title: string;
  answer: string;
  rows: Line[];
}

export const OAKLINE: Fold[] = [
  {
    title: 'Dana and Lee',
    answer: 'Paid on time, 12 months in a row',
    rows: [
      { what: 'Next rent', about: 'January 1', amount: '$2,350.00' },
      { what: 'Lease', about: 'February 12, 2025 to February 12, 2027' },
      { what: 'Deposit', about: 'Held since they moved in', amount: '$2,350.00' },
    ],
  },
  {
    title: 'Money',
    answer: 'Made $1,826 this year, after everything',
    rows: [
      { what: 'Rent', about: '12 months', amount: '$28,200.00' },
      { what: 'Property tax', about: '', amount: '−$9,127.85' },
      { what: 'Mortgage', about: 'Interest and principal', amount: '−$12,894.60' },
      { what: 'Insurance', about: '$435 more next year', amount: '−$2,145.00' },
      { what: 'Repairs, yard, and the rest', about: '', amount: '−$2,206.55' },
    ],
  },
  {
    title: 'The house',
    answer: 'AC under warranty. The garage opener is getting old',
    rows: [
      { what: 'Air conditioner', about: 'Coolridge, from August. Under warranty until 2036' },
      { what: 'Garage door opener', about: 'Liftwell, 11 years old. These last 10 to 15' },
      { what: 'Built in 1998', about: '3 bedrooms, 2 bathrooms, 1,480 square feet' },
    ],
  },
  {
    title: 'The county',
    answer: 'Asks too much. ypuf writes the protest in April',
    rows: [
      {
        what: 'Valued 10.1% over homes like it',
        about: 'About $890 a year. The day to protest by is in May',
      },
    ],
  },
];

export const MONEY: Fold[] = [
  {
    title: 'Rent',
    answer: '$8,220 of $10,415 is in. Marcus and Priya are late',
    rows: [
      { what: 'Dana and Lee Ruiz', about: 'Oakline house', amount: '$2,350.00' },
      { what: 'Grace Lindgren', about: 'Cedar townhouse', amount: '$2,195.00' },
      { what: 'Elena Cruz', about: 'Fourth Street, Unit D', amount: '$1,525.00' },
      { what: 'Marcus Bell', about: '9 days late', amount: '$0 of $1,450.00' },
      { what: 'Priya Shah', about: '12 days late', amount: '$750 of $1,495.00' },
    ],
  },
  {
    title: 'What goes out',
    answer: 'Nothing left to pay in December',
    rows: [
      { what: 'Insurance for Oakline', about: 'January 14', amount: '$2,580.00' },
      { what: 'Property tax for all three', about: 'January 31', amount: 'About $24,900' },
    ],
  },
  {
    title: 'What each one makes',
    answer: 'Fourth Street carries the other two',
    rows: [
      { what: 'Fourth Street', about: '', amount: '$31,480.00' },
      { what: 'Cedar townhouse', about: '', amount: '$9,115.00' },
      { what: 'Oakline house', about: '', amount: '$1,826.00' },
    ],
  },
  {
    title: 'Taxes for 2026',
    answer: 'Ready for your tax preparer, except for one receipt',
    rows: [
      {
        what: 'The new AC',
        about: 'August 9. Take a photo of the receipt, and it’s complete',
        amount: '$7,850.00',
      },
    ],
  },
];
