import {
  type AboutApplicant,
  type AboutGroup,
  APPLICANT_CONSENT_VERSION,
  type Application,
} from '../../shared/applying.ts';
import { daysAfter, daysBetween, monthsAfter } from '../../shared/dates.ts';
import { listingAddress } from '../../shared/listings.ts';
import { type FactId, type Goes, PAGE_PARTS, type Place } from '../../shared/own-papers.ts';
import { PAPER_TERMS_VERSION } from '../../shared/papers/index.ts';
import type { ExpenseList, Listing } from '../../shared/records.ts';
import { newToken } from '../sticker.ts';
import {
  buyHomes,
  type Homes,
  type Leases,
  marcusWasLate,
  moveTenantsIn,
  TOM_CAME_DAYS_AGO,
  TOM_LEFT_DAYS_AGO,
} from './homes.ts';
import { PAINT } from './paint-receipt.ts';
import { GRACE } from './signature.ts';
import type { Stage } from './stage.ts';
import { firstDayOfBooks, sortTheBank } from './year.ts';

/**
 * The made-up rentals that every visitor gets. Each feature has something in the middle of happening, so that there is
 * something to do on every page.
 */
export async function tellStory(stage: Stage): Promise<void> {
  const homes = await buyHomes(stage);
  const leases = await moveTenantsIn(stage, homes, firstDayOfBooks(stage.day(0)));
  await setHouseRules(stage, homes);
  await fixThings(stage, homes);
  await fillHouseBook(stage, homes);
  await sortTheBank(stage, homes, leases);
  await stage.landlord(9)('agree_to_papers', { version: PAPER_TERMS_VERSION });
  await Promise.all([
    answerOnce(stage),
    keepReceipts(stage),
    billsComeIn(stage, homes),
    taxBillsComeIn(stage, homes),
    walkThrough(stage, leases),
    advertise(stage, homes).then((listingId) => peopleApply(stage, listingId)),
    bringInOldRecords(stage),
    askForRent(stage, leases),
    giveNotice(stage, leases),
    sendPetPaper(stage, leases),
    keepHouseRules(stage),
    seeWhatOthersAsk(stage, leases),
  ]);
}

/** Small jobs for the plumber go ahead. A reminder about late rent still asks, so there is one to answer. */
async function setHouseRules({ clusterId, landlord }: Stage, { vendors }: Homes): Promise<void> {
  await landlord(40)('set_house_rules', {
    clusterId,
    reminderDays: null,
    repairs: { limit: '250.00', vendorIds: [vendors.plumber] },
    notes: 'Nobody comes before 9 in the morning. Elena works nights, so call her after 2.',
  });
}

async function fixThings(
  stage: Stage,
  { properties, units, vendors, stickerInB, tokenInB }: Homes,
): Promise<void> {
  const { day, landlord, agent, addPicture, reportFromSticker } = stage;
  const place = { propertyId: properties.fourth };
  const waterPhotoId = await addPicture('water-shutoff.jpg', 'photo', 'Water shutoff in Unit B', place, 40);
  await landlord(40)('update_sticker', { stickerId: stickerInB, waterPhotoId });
  const { id: disposal } = await landlord(9)('create_repair', {
    propertyId: properties.fourth,
    unitId: units.d,
    title: 'Garbage disposal jammed',
    job: 'appliance_repair',
    reportedBy: 'Elena Cruz',
  });
  await agent(9)('book_repair', {
    repairId: disposal,
    vendorId: vendors.plumber,
    scheduledOn: day(-7),
    arrival: 'between 2 and 4',
    quote: '200.00',
  });
  await landlord(7)('finish_repair', { repairId: disposal, doneOn: day(-7), cost: '185.00' });
  const { id: garageDoor } = await landlord(96)('create_repair', {
    propertyId: properties.oakline,
    title: 'Garage door won’t close',
    job: 'garage_door',
    vendorId: vendors.handyman,
    reportedBy: 'Dana Ruiz',
  });
  await landlord(96)('finish_repair', { repairId: garageDoor, doneOn: day(-96), cost: '240.00' });
  await landlord(4)('create_repair', {
    propertyId: properties.cedar,
    title: 'Old water heater needs replacing',
    details: 'It came with the house, and there’s rust at the bottom. No leak yet.',
    job: 'water_heater_new',
    vendorId: vendors.plumber,
    quote: '1780.00',
    scheduledOn: day(3),
    arrival: 'between 9 and noon',
  });
  await landlord(6)('create_repair', {
    propertyId: properties.cedar,
    title: 'Heat tune-up before the cold',
    job: 'ac_repair',
    vendorId: vendors.air,
    scheduledOn: day(0),
    arrival: 'between 1 and 3',
  });
  await reportFromSticker(
    tokenInB,
    {
      title: 'Water under the kitchen sink',
      job: 'faucet_sink',
      details: 'It drips when the faucet runs. I put a bucket under it.',
      isUrgent: false,
      name: 'Priya',
      contact: '(512) 555-0186',
    },
    ['sink-leak.jpg'],
    0.2,
  );
}

/** One thing is under warranty, one is worn out, and one breaks right now. The brands are made up. */
/** What Sam answers on every lease, so that the next one is nearly done. */
async function answerOnce({ clusterId, landlord }: Stage): Promise<void> {
  await landlord()('save_usual_answers', {
    clusterId,
    paper: 'lease',
    answers: {
      payHow: 'bank transfer or check',
      payTo: 'Sam Rivera',
      cash: 'no',
      lateFee: '75',
      dailyFee: '0',
      tenantPays: 'electricity, gas, and internet',
      landlordPays: 'water and trash',
      smoking: 'never',
      insurance: 'required',
      emergencyPhone: '(512) 555-0100',
    },
  });
}

/** Grace signed for the dog yesterday. Now it's the visitor's turn. */
async function sendPetPaper({ clusterId, landlord, signByLink }: Stage, { grace }: Leases): Promise<void> {
  const { links } = await landlord(2)<{ links: { link: string }[] }>('send_for_signing', {
    clusterId,
    paper: 'pets',
    leaseId: grace,
    answers: {
      pets: 'Dog, beagle, Biscuit, 4 years old, 24 pounds',
      petDeposit: '300',
      petFee: '0',
      petRent: '25',
    },
    emails: { 'Grace Lindgren': 'grace@example.com' },
  });
  await signByLink(links[0]?.link ?? '', { name: 'Grace Lindgren', strokes: GRACE }, 1);
}

/** A PDF of Sam's own, with everything in its place already. The numbers are points on a US Letter page. */
async function keepHouseRules({ clusterId, landlord, addPicture }: Stage): Promise<void> {
  const inParts = (points: number, all: number) => Math.round((points / all) * PAGE_PARTS);
  const on = (x: number, line: number, w: number, h = 15): Place => ({
    page: 0,
    x: inParts(x, 612),
    y: inParts(line - h + 1, 792),
    w: inParts(w, 612),
    h: inParts(h, 792),
  });
  const text = (fact: FactId | null, label = ''): Goes => ({ kind: 'text', fact, label });
  const boxes: [Place, Goes][] = [
    [on(146, 122, 400), text('address')],
    [on(108, 148, 438), text('tenants')],
    [on(94, 174, 160), text('startsOn')],
    [on(166, 342, 90), text(null, 'Parking spaces')],
    [on(382, 342, 164), text(null, 'Car, color, and plate')],
    [on(64, 516, 10, 10), { kind: 'tick', label: 'They got the bins' }],
    ...(['tenant1', 'tenant2', 'landlord1'] as const).flatMap((who, i): [Place, Goes][] => [
      [on(64, 602 + i * 46, 270, 26), { kind: 'signature', who }],
      [on(370, 602 + i * 46, 176), { kind: 'signed_on', who }],
    ]),
  ];
  const fileId = await addPicture('house-rules.pdf', 'document', 'House rules and parking.pdf', {}, 40);
  const name = 'House rules and parking';
  const { id: ownPaperId } = await landlord(40)<{ id: string }>('add_own_paper', { clusterId, fileId, name });
  await landlord(40)('save_own_paper', {
    ownPaperId,
    boxes: boxes.map(([place, goes], i) => ({ id: `box-${i + 1}`, ...place, goes })),
  });
}

async function fillHouseBook({ day, landlord }: Stage, { properties, units }: Homes): Promise<void> {
  const add = (propertyId: string, equipment: Record<string, unknown>) =>
    landlord(5)('create_equipment', { propertyId, ...equipment });
  const today = day(0);
  await add(properties.oakline, {
    kind: 'air_conditioner',
    brand: 'Coolridge',
    model: 'CR-36A14',
    serial: '4826K10377',
    madeOn: day(-170).slice(0, 7),
    installedOn: day(-139),
    warrantyUntil: monthsAfter(day(-139), 120),
    notes: 'Parts are covered for 10 years. Hill Country Air has the paperwork.',
  });
  await add(properties.oakline, {
    kind: 'garage_opener',
    brand: 'Liftwell',
    model: 'LW-800',
    madeOn: String(Number(today.slice(0, 4)) - 11),
  });
  await add(properties.cedar, {
    kind: 'water_heater',
    brand: 'Everwarm',
    model: 'EW-40-2T',
    serial: 'A1609-55120',
    madeOn: '2016-02',
    notes: 'In the garage closet. The shutoff is the blue handle above it.',
  });
  await add(properties.cedar, { kind: 'furnace', brand: 'Coolridge', model: 'CF-60', madeOn: '2016' });
  await add(properties.cedar, {
    kind: 'refrigerator',
    brand: 'Frostline',
    model: 'FL-22S',
    serial: 'FL9027731',
    installedOn: day(-61),
    warrantyUntil: monthsAfter(day(-61), 12),
  });
  await add(properties.fourth, {
    kind: 'smoke_alarm',
    name: 'Smoke alarms, all units',
    madeOn: day(-60).slice(0, 7),
    installedOn: day(-24),
  });
  await add(properties.fourth, {
    unitId: units.d,
    kind: 'disposal',
    brand: 'Grindmaster',
    madeOn: String(Number(today.slice(0, 4)) - 8),
  });
}

/** Which expenses have a picture of their receipt, by who was paid. */
const RECEIPTS: Record<string, string> = {
  'Smoke alarms and batteries': 'receipt-hardware.jpg',
  'Ants, inside and out': 'receipt-pest.jpg',
  'Garbage disposal jammed': 'receipt-plumber.jpg',
  'Fence boards and posts': 'receipt-lumber.jpg',
  'New AC': 'receipt-air.jpg',
};

async function keepReceipts({ clusterId, landlord, addPicture, haveRead }: Stage): Promise<void> {
  const { expenses } = await landlord()<ExpenseList>('list_expenses', {
    clusterId,
    limit: 500,
  });
  const receipts = expenses.flatMap(({ id, description }) => {
    const picture = RECEIPTS[description ?? ''];
    return picture ? [{ id, picture, name: description ?? '' }] : [];
  });
  await Promise.all(
    receipts.map(({ id, picture, name }) => addPicture(picture, 'receipt', name, { expenseId: id }, 5)),
  );
  const paint = await addPicture('receipt-paint.jpg', 'receipt', 'Paint store', {}, 1);
  await haveRead(paint, {
    ...PAINT,
    problem: null,
    spentOn: null,
    description: 'Paint, rollers, and tape',
    street: null,
    zip: null,
    unsure: [],
  });
}

/** The loans in year.ts are paid on the 5th. */
function nextFifth(today: string): string {
  const fifth = `${today.slice(0, 7)}-05`;
  return today < fifth ? fifth : monthsAfter(fifth, 1);
}

/** About what each one will be this year. The ones they paid last time are in year.ts. */
const TAX_ESTIMATES = { oakline: '9400.00', cedar: '7100.00', fourth: '14800.00' } as const;

/** What ypuf adds by itself each fall for real rentals. */
async function taxBillsComeIn({ day, landlord }: Stage, { properties }: Homes): Promise<void> {
  const today = day(0);
  const thisJanuary = `${today.slice(0, 4)}-01-31`;
  const dueOn = today <= thisJanuary ? thisJanuary : `${Number(today.slice(0, 4)) + 1}-01-31`;
  for (const home of ['oakline', 'cedar', 'fourth'] as const) {
    await landlord(12)('create_bill', {
      propertyId: properties[home],
      title: 'Property tax',
      category: 'taxes',
      dueOn,
      estimate: TAX_ESTIMATES[home],
    });
  }
}

/** Three times in a row, so ypuf offers to write the next one down. That one is due in 8 days. */
async function payDuesOnTheirDay({ day, landlord }: Stage, propertyId: string): Promise<void> {
  const next = day(8);
  const daysAgo = (date: string) => daysBetween(date, day(0));
  const [first = next, ...others] = [-9, -6, -3].map((months) => monthsAfter(next, months));
  const { id } = await landlord(daysAgo(first) + 10)<{ id: string }>('create_bill', {
    propertyId,
    title: 'HOA dues',
    category: 'other',
    vendor: 'Cedar Bend HOA',
    dueOn: first,
    amount: '285.00',
    everyMonths: 3,
  });
  let billId = id;
  for (const paidOn of [first, ...others]) {
    const { nextBillId } = await landlord(daysAgo(paidOn))<{ nextBillId: string }>('pay_bill', {
      billId,
      paidOn,
    });
    billId = nextBillId;
  }
}

async function billsComeIn(stage: Stage, { properties }: Homes): Promise<void> {
  const { clusterId, day, landlord } = stage;
  const act = landlord(10);
  await payDuesOnTheirDay(stage, properties.cedar);
  await act('create_bill', {
    propertyId: properties.oakline,
    title: 'Landlord insurance',
    category: 'insurance',
    dueOn: day(19),
    amount: '2580.00',
    everyMonths: 12,
  });
  await act('create_bill', {
    propertyId: properties.oakline,
    title: 'Mortgage',
    category: 'mortgage_interest',
    vendor: 'Pecan Valley Bank',
    dueOn: nextFifth(day(0)),
    amount: '1074.55',
    everyMonths: 1,
    paysItself: true,
    loan: { rate: '4.375', balance: '181030.00' },
  });
  await act('create_bill', {
    clusterId,
    title: 'Umbrella insurance',
    category: 'insurance',
    dueOn: day(75),
    amount: '480.00',
    everyMonths: 12,
  });
}

const ROOMS = [
  { room: 'Living room', picture: 'living.jpg', in: 'Clean. New blinds.', out: 'Clean. Small nail holes.' },
  {
    room: 'Kitchen',
    picture: 'kitchen.jpg',
    in: 'Clean. Everything works.',
    out: 'Clean. Everything works.',
  },
  { room: 'Bedroom 1', picture: 'bedroom.jpg', in: 'Clean. Window is fine.', out: 'Window pane is cracked.' },
];

async function walkThrough({ day, landlord, addPicture }: Stage, { tom }: Leases): Promise<void> {
  for (const { room, picture, ...notes } of ROOMS) {
    for (const moment of ['in', 'out'] as const) {
      const isBroken = moment === 'out' && room === 'Bedroom 1';
      const daysAgo = moment === 'in' ? 58 : TOM_LEFT_DAYS_AGO;
      const takenOn = day(-(moment === 'in' ? TOM_CAME_DAYS_AGO : TOM_LEFT_DAYS_AGO));
      await landlord(daysAgo)('note_condition', { leaseId: tom, moment, room, note: notes[moment] });
      const seen = isBroken ? 'bedroom-cracked.jpg' : picture;
      await addPicture(seen, 'photo', room, { leaseId: tom, moment, room }, daysAgo, takenOn);
    }
  }
}

const PHOTOS = [
  ['fourth-front.jpg', 'Front'],
  ['living.jpg', 'Living room'],
  ['kitchen.jpg', 'Kitchen'],
  ['bedroom.jpg', 'Bedroom'],
  ['bath.jpg', 'Bath'],
] as const;

/** Resolves to the ad for the empty unit. */
async function advertise(
  { day, landlord, addPicture }: Stage,
  { properties, units }: Homes,
): Promise<string> {
  const photoIds: string[] = [];
  for (const [picture, name] of PHOTOS) {
    photoIds.push(await addPicture(picture, 'photo', name, { propertyId: properties.fourth }, 9));
  }
  const { id: listingId } = await landlord(9)('create_listing', {
    propertyId: properties.fourth,
    unitId: units.c,
    headline: 'Bright two bedroom near downtown Round Rock',
    description:
      'Upstairs two bedroom, one bath, with a new range and blinds. The living room gets the morning sun. Perfect for a young family.',
    rent: '1525.00',
    deposit: '1525.00',
    availableOn: day(9),
    isGuess: true,
    leaseMonths: 12,
    contact: 'Text Sam at (512) 555-0100',
    parking: 'One covered spot, one open',
    laundry: 'Hookups in the unit',
    photoIds,
  });
  const lastTime = await landlord(230)('create_listing', {
    propertyId: properties.cedar,
    headline: 'Three bedroom townhouse with a garage',
    description: 'Three bedrooms, two and a half baths, and a fenced patio. Built in 2016.',
    rent: '2195.00',
    deposit: '2195.00',
    availableOn: day(-215),
    leaseMonths: 12,
  });
  const post = await landlord(230)('record_listing_post', {
    listingId: lastTime.id,
    site: 'Zillow',
    postedOn: day(-230),
  });
  await landlord(216)('update_listing_post', { postId: post.id, takenDownOn: day(-216) });
  return listingId;
}

/** One is first in line, a couple comes second, and somebody still waits for her brother. */
async function peopleApply(stage: Stage, listingId: string): Promise<void> {
  const { clusterId, day, landlord, applyFromSign, finishPart } = stage;
  await landlord(8)('save_usual_answers', {
    clusterId,
    paper: 'application',
    answers: {
      fee: '0',
      income: 'Income before taxes of at least 3 times the rent, for everyone applying together.',
      rentalHistory: 'No eviction and no unpaid rent owed to an earlier landlord in the last 5 years.',
      credit: 'No unpaid debt to a landlord or a utility. A low score alone isn’t a no.',
      criminal:
        'Convictions are looked at one by one: what it was, how long ago, and what has happened since. An arrest without a conviction doesn’t count.',
    },
  });
  const { url } = await landlord(8)<{ url: string }>('take_applications', { listingId, isOn: true });
  const ad = await landlord(8)<Listing>('get_listing', { listingId });
  const seen = { ...ad.rules, address: listingAddress(ad), rent: ad.rent, deposit: ad.deposit };
  const person = (name: string, email: string, phone: string, about: Partial<AboutApplicant>) => ({
    name,
    email,
    phone,
    about: { leaving: null, before: null, more: null, rentNow: null, landlord: null, ...about },
    signature: name,
    consentVersion: APPLICANT_CONSENT_VERSION,
  });
  const apply = (me: ReturnType<typeof person>, others: string[], group: AboutGroup, daysAgo: number) =>
    applyFromSign(url, listingId, { token: newToken(), me, seen, others, group }, daysAgo);
  await apply(
    person('Mia Torres', 'mia@example.com', '(512) 555-0143', {
      address: '1406 Mays Crossing, Apt 212, Round Rock, TX 78664',
      livedThere: 'over_2',
      rentNow: '1380.00',
      landlord: 'Mays Crossing office, (512) 555-0190',
      leaving: 'Closer to work, and fewer stairs',
      income: '5400.00',
      incomeFrom: 'Dental hygienist at Round Rock Smiles since 2021',
    }),
    [],
    { moveInOn: day(12), people: 1, pets: 'One cat, 9 pounds' },
    2,
  );
  const jonah = await apply(
    person('Jonah Adler', 'jonah@example.com', '(512) 555-0172', {
      address: '77 Llano Ct, Pflugerville, TX 78660',
      livedThere: 'under_2',
      rentNow: '1490.00',
      landlord: 'Bev Turner, (512) 555-0106',
      leaving: 'The house is being sold',
      before: { address: '3 Hill St, Waco, TX 76701', landlord: 'My parents' },
      income: '3650.00',
      incomeFrom: 'Line cook at Copper Kettle, and weekends at the farmers’ market',
    }),
    ['Ruth Adler'],
    { moveInOn: null, people: 3, pets: null },
    1.5,
  );
  await finishPart(
    jonah.others[0]?.link ?? '',
    {
      token: newToken(),
      me: person('Ruth Adler', 'ruth@example.com', '(512) 555-0138', {
        address: '77 Llano Ct, Pflugerville, TX 78660',
        livedThere: 'under_2',
        rentNow: '1490.00',
        landlord: 'Bev Turner, (512) 555-0106',
        before: { address: '3 Hill St, Waco, TX 76701', landlord: null },
        income: '2900.00',
        incomeFrom: 'Teacher’s aide at Llano Elementary',
        more: 'We paid two weeks late once, in March, when Jonah was between jobs. Bev knows about it.',
      }),
    },
    1,
  );
  await apply(
    person('Sofia Marin', 'sofia@example.com', '(512) 555-0121', {
      address: '2015 Greenlawn Blvd, Apt 9, Round Rock, TX 78664',
      livedThere: 'over_2',
      rentNow: '1210.00',
      landlord: 'Greenlawn Flats, (512) 555-0155',
      income: '3100.00',
      incomeFrom: 'Vet tech at Brushy Creek Animal Clinic',
    }),
    ['Luis Marin'],
    { moveInOn: day(30), people: 2, pets: null },
    0.3,
  );
  const [first] = await landlord()<Application[]>('list_applications', { clusterId, listingId });
  for (const what of ['id', 'income'] as const) {
    await landlord(1)('check_applicant', { applicantId: first?.applicants[0]?.id, what, on: day(-1) });
  }
}

/** What the AI found in last year's shoebox. Nothing counts until the visitor says so. */
async function bringInOldRecords({ clusterId, day, agent }: Stage): Promise<void> {
  const year = Number(day(0).slice(0, 4)) - 2;
  const row = (line: number, expense: Record<string, unknown>) => ({
    source: `Old rentals.xlsx, row ${line}`,
    ...expense,
  });
  await agent(2)('draft_records', {
    clusterId,
    expenses: [
      row(14, {
        spentOn: `${year}-03-09`,
        amount: '129.99',
        category: 'supplies',
        vendor: 'Pecan Hardware',
        description: 'Door locks',
      }),
      row(15, {
        spentOn: `${year}-05-22`,
        amount: '610.00',
        category: 'repairs',
        vendor: 'Hill Country Air',
        description: 'AC tune-up and a new capacitor',
      }),
      row(19, {
        spentOn: `${year}-10-03`,
        amount: '88.00',
        category: 'cleaning_maintenance',
        vendor: 'Lone Star Pest',
        description: 'Wasps on the patio',
      }),
    ],
  });
}

/** Homes like Dana's. The streets are made up. */
const NEARBY: [
  street: string,
  rent: number,
  squareFeet: number,
  miles: number,
  listed: number,
  gone: number,
][] = [
  ['4102 Pecan Grove Ln', 2395, 1690, 0.3, 61, 52],
  ['1911 Larkspur Bend', 2375, 1655, 0.6, 88, 74],
  ['6620 Quail Hollow Dr', 2450, 1780, 0.8, 47, 31],
  ['708 Mesa Oak Trl', 2525, 1810, 0.9, 73, 0],
  ['3315 Copperfield Way', 2425, 1702, 1.1, 40, 28],
  ['5207 Windmill Run', 2595, 1848, 1.2, 66, 0],
  ['1244 Sage Creek Loop', 2350, 1590, 1.4, 95, 86],
  ['8901 Heron Pass', 2495, 1735, 1.7, 21, 0],
];

async function seeWhatOthersAsk({ day, haveAsked }: Stage, { dana }: Leases): Promise<void> {
  const comparables = NEARBY.map(([street, price, squareFootage, distance, listed, gone]) => ({
    formattedAddress: `${street}, Austin, TX 78748`,
    price,
    bedrooms: 3,
    bathrooms: 2,
    squareFootage,
    distance,
    status: gone === 0 ? 'Active' : 'Inactive',
    listedDate: day(-listed),
    removedDate: gone === 0 ? null : day(-gone),
  }));
  await haveAsked(dana, { comparables }, 2);
}

/** The AI wrote to a late tenant. It waits for the visitor's yes. */
/** Half a year ago. He paid before the three days were over. */
async function giveNotice({ day, landlord, addPicture }: Stage, { marcus }: Leases): Promise<void> {
  const due = marcusWasLate(day);
  const receivedOn = daysAfter(due, 9);
  const daysAgo = daysBetween(receivedOn, day(0));
  const place = { leaseId: marcus };
  const photo = await addPicture('notice-table.jpg', 'photo', 'The notice on his table', place, daysAgo);
  await landlord(daysAgo)('record_notice', {
    leaseId: marcus,
    kind: 'pay_or_vacate',
    answers: {
      owed: '1450.00',
      since: due,
      payHow: 'bank transfer or check',
      receivedOn,
      days: '3',
      contact: '(512) 555-0100',
    },
    givenOn: receivedOn,
    givenAt: '17:40',
    how: 'inside',
    details: 'On the kitchen table, after knocking twice',
    givenBy: 'Sam Rivera',
    fileIds: [photo],
  });
}

async function askForRent({ agent }: Stage, { marcus }: Leases): Promise<void> {
  const { id: messageId } = await agent(0.1)('draft_usual_message', {
    leaseId: marcus,
    about: { kind: 'late_rent' },
  });
  await agent(0.1)('send_message', { messageId });
}
