import { monthsAfter } from '../../shared/dates.ts';
import { weekday } from '../../shared/format.ts';
import type { Sticker, Weekday } from '../../shared/repairs.ts';
import type { Stage } from './stage.ts';

/** Every person, street, and company in here is made up. */

const paint = (walls: string, roof: string, door: string, style: string, trees: string) => ({
  walls,
  roof,
  door,
  style,
  trees,
});

export interface Homes {
  properties: { oakline: string; fourth: string; cedar: string };
  units: { a: string; b: string; c: string; d: string };
  vendors: { plumber: string; air: string; handyman: string };
  stickerInB: string;
  /** The secret part of what the code on it opens. */
  tokenInB: string;
}

export async function buyHomes({ clusterId, day, landlord }: Stage): Promise<Homes> {
  const act = landlord(60);
  await act('rename_cluster', { clusterId, name: 'Rivera rentals' });
  const sam = await act('create_owner', { clusterId, name: 'Sam Rivera', kind: 'person' });
  const llc = await act('create_owner', { clusterId, name: 'Cedar Bend Homes LLC', kind: 'llc' });
  const oakline = await act('create_property', {
    clusterId,
    nickname: 'Oakline house',
    street: '2210 Oakline Ave',
    city: 'Austin',
    state: 'TX',
    zip: '78704',
    county: 'Travis',
    kind: 'single_family',
    building: 'house',
    bedrooms: 3,
    bathrooms: 2,
    squareFeet: 1480,
    yearBuilt: 1998,
    purchasedOn: day(-2380),
    purchasePrice: '385000.00',
    landSharePercent: 38,
    house: { ...paint('#dfe6e2', '#4a5560', '#b4532a', 'bungalow', 'oak'), hasFence: true },
  });
  const units = ['A', 'B', 'C', 'D'].map((name) => ({ name, bedrooms: 2, bathrooms: 1, squareFeet: 860 }));
  const fourth = await act('create_property', {
    clusterId,
    nickname: 'Fourth Street',
    street: '815 Fourth St',
    city: 'Round Rock',
    state: 'TX',
    zip: '78664',
    county: 'Williamson',
    kind: 'multi_family',
    building: 'fourplex',
    squareFeet: 3440,
    yearBuilt: 1984,
    purchasedOn: day(-1690),
    purchasePrice: '720000.00',
    landSharePercent: 24,
    units,
    house: paint('#d9c7a5', '#3f5c4b', '#c99a2e', 'fourplex', 'oak'),
  });
  const cedar = await act('create_property', {
    clusterId,
    nickname: 'Cedar townhouse',
    street: '118 Cedar Bend',
    city: 'Georgetown',
    state: 'TX',
    zip: '78626',
    county: 'Williamson',
    kind: 'single_family',
    building: 'townhouse',
    bedrooms: 3,
    bathrooms: 2.5,
    squareFeet: 1610,
    yearBuilt: 2016,
    purchasedOn: day(-1370),
    purchasePrice: '342000.00',
    house: { ...paint('#a9574a', '#38404d', '#21486b', 'townhouse', 'cypress'), siding: 'brick' },
  });
  const owned = (propertyId: string, ownerId: string) =>
    act('set_property_owners', { propertyId, owners: [{ ownerId, percent: 100 }] });
  await Promise.all([owned(oakline.id, sam.id), owned(fourth.id, sam.id), owned(cedar.id, llc.id)]);

  const [a, b, c, d] = (
    await act<{ units: { id: string }[] }>('get_property', { propertyId: fourth.id })
  ).units.map(({ id }) => id) as [string, string, string, string];

  const plumber = await act('create_vendor', {
    clusterId,
    name: 'Bluebonnet Plumbing',
    trade: 'Plumber',
    phone: '(512) 555-0110',
    notes: 'Comes the same week. Takes checks.',
  });
  const air = await act('create_vendor', {
    clusterId,
    name: 'Hill Country Air',
    trade: 'AC and heat',
    phone: '(512) 555-0164',
  });
  const handyman = await act('create_vendor', {
    clusterId,
    name: 'Ray Whitlock',
    trade: 'Handyman',
    phone: '(512) 555-0128',
  });

  const inside = {
    waterShutoff: 'Under the kitchen sink, blue handle',
    breaker: 'Hall closet, gray door',
    emergencyPhone: '(512) 555-0100',
    trashDay: 'Tuesday',
    trashNotes: 'Recycling goes out every other week. Bins live behind the side gate.',
    wifiName: 'Fourth Street',
    wifiPassword: 'pecan-pie-1204',
    parking: 'One spot each, behind the building. The street is free after 6.',
    howToPay: 'Zelle to rent@example.com by the 1st, with your unit in the note.',
  };
  await Promise.all([
    act('create_sticker', { propertyId: fourth.id, unitId: b, ...inside }),
    act('create_sticker', { propertyId: fourth.id, unitId: a, ...inside }),
    act('create_sticker', { propertyId: fourth.id, unitId: d, ...inside }),
    act('create_sticker', {
      propertyId: oakline.id,
      waterShutoff: 'Box by the front walk, quarter turn',
      breaker: 'Garage, left wall',
      gasShutoff: 'Meter on the east side, needs a wrench',
      emergencyPhone: '(512) 555-0100',
      trashDay: weekday(day(0)) as Weekday,
      parking: 'The garage and the driveway.',
      howToPay: 'Zelle to rent@example.com by the 1st.',
    }),
  ]);
  const stickers = await act<Sticker[]>('list_stickers', { clusterId });
  const inB = stickers.find(({ unitId }) => unitId === b);
  return {
    properties: { oakline: oakline.id, fourth: fourth.id, cedar: cedar.id },
    units: { a, b, c, d },
    vendors: { plumber: plumber.id, air: air.id, handyman: handyman.id },
    stickerInB: inB?.id ?? '',
    tokenInB: inB?.url.split('/').at(-1) ?? '',
  };
}

export interface Leases {
  dana: string;
  marcus: string;
  priya: string;
  tom: string;
  elena: string;
  grace: string;
}

/** The day of the month that was this many days ago, so that every day of the demo has the same rent late and paid. */
export const dueDayAgo = (day: Stage['day'], days: number): number =>
  Math.min(28, Number(day(-days).slice(8)));

export const LATE_DAYS = { marcus: 9, priya: 12 };
/** The rent that he paid late once, half a year ago, after a notice. */
export const marcusWasLate = (day: Stage['day']): string => {
  const month = monthsAfter(`${day(-LATE_DAYS.marcus).slice(0, 7)}-01`, -6).slice(0, 7);
  return `${month}-${String(dueDayAgo(day, LATE_DAYS.marcus)).padStart(2, '0')}`;
};
export const MARCUS_PAID_AFTER = 11;

/** Their rent came in this week. */
export const PAID_DAYS = { elena: 4, grace: 3 };
export const TOM_LEFT_DAYS_AGO = 12;
export const TOM_CAME_DAYS_AGO = 742;

/** `countFrom` is the first month the demo has bank lines for. */
export async function moveTenantsIn(
  { day, landlord }: Stage,
  { properties, units }: Homes,
  countFrom: string,
): Promise<Leases> {
  const act = landlord(58);
  const lease = async (fields: Record<string, unknown>) =>
    (await act('create_lease', { propertyId: properties.fourth, countFrom, ...fields })).id;
  const [dana, marcus, priya, tom, elena, grace] = await Promise.all([
    lease({
      propertyId: properties.oakline,
      tenants: [
        { name: 'Dana Ruiz', email: 'dana@example.com', phone: '(512) 555-0142' },
        { name: 'Lee Ruiz', email: 'lee@example.com' },
      ],
      startsOn: day(-682),
      endsOn: day(48),
      rent: '2350.00',
      deposit: '2350.00',
    }),
    lease({
      unitId: units.a,
      tenants: [{ name: 'Marcus Bell', email: 'marcus@example.com', phone: '(512) 555-0119' }],
      startsOn: day(-912),
      rent: '1450.00',
      deposit: '1450.00',
      dueDay: dueDayAgo(day, LATE_DAYS.marcus),
    }),
    lease({
      unitId: units.b,
      tenants: [{ name: 'Priya Shah', email: 'priya@example.com', phone: '(512) 555-0186' }],
      startsOn: day(-540),
      endsOn: day(190),
      rent: '1495.00',
      deposit: '1495.00',
      dueDay: dueDayAgo(day, LATE_DAYS.priya),
    }),
    lease({
      unitId: units.c,
      tenants: [{ name: 'Tom Okafor', email: 'tom@example.com', phone: '(512) 555-0177' }],
      startsOn: day(-TOM_CAME_DAYS_AGO),
      endsOn: day(-TOM_LEFT_DAYS_AGO),
      rent: '1450.00',
      deposit: '1450.00',
    }),
    lease({
      unitId: units.d,
      tenants: [{ name: 'Elena Cruz', email: 'elena@example.com', phone: '(512) 555-0153' }],
      startsOn: day(-401),
      endsOn: day(329),
      rent: '1475.00',
      deposit: '1475.00',
      dueDay: dueDayAgo(day, PAID_DAYS.elena),
    }),
    lease({
      propertyId: properties.cedar,
      tenants: [{ name: 'Grace Lindgren', email: 'grace@example.com', phone: '(512) 555-0131' }],
      startsOn: day(-215),
      endsOn: day(150),
      rent: '2195.00',
      deposit: '2195.00',
      dueDay: dueDayAgo(day, PAID_DAYS.grace),
    }),
  ]);
  await landlord(TOM_LEFT_DAYS_AGO)('end_lease', { leaseId: tom, movedOutOn: day(-TOM_LEFT_DAYS_AGO) });
  return { dana, marcus, priya, tom, elena, grace };
}
