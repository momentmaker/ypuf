import { FILING } from './filing.ts';
import { type Closeness, COUNTIES, type Comparable, type CountyHome, PARCEL_BUILDINGS } from './taxes.ts';

/** Everything on paper for one protest. The page to print and the text for an agent both come from this. */
export interface Packet {
  taxYear: number;
  district: string;
  sendTo: readonly string[];
  /** Empty when the owner hasn't said, so there is a line to write on. */
  owners: string[];
  home: CountyHome;
  /** The median of the adjusted values. */
  opinion: number;
  /** What the owner asks for. The same, unless they chose another value. */
  asking: number;
  reasons: string[];
  method: string[];
  comparables: Comparable[];
}

export function wholeDollars(value: number): string {
  return `${value < 0 ? '−' : ''}$${Math.abs(value).toLocaleString('en-US')}`;
}

export const perSquareFoot = (rate: number): string => `$${rate.toFixed(2)}`;

const squareFeet = (area: number): string => `${area.toLocaleString('en-US')} sq ft`;

/** Written as the district writes it, so they can find it. */
export const placeOf = ({ address, city, zip }: CountyHome): string =>
  [address, city, ['TX', zip].filter(Boolean).join(' ')].filter(Boolean).join(', ');

interface PacketFacts {
  home: CountyHome;
  owners: string[];
  opinion: number;
  asking: number;
  closeness: Closeness;
  found: number;
  comparables: Comparable[];
}

export function buildPacket(facts: PacketFacts): Packet {
  const { home, opinion, asking, closeness, found, comparables } = facts;
  const { district } = COUNTIES[home.county];
  const kind = PARCEL_BUILDINGS[home.building].toLowerCase();
  const chosen =
    found > comparables.length
      ? `${found} homes fit, and these are the ${comparables.length} nearest in size.`
      : `All ${found} homes that fit are here.`;
  return {
    taxYear: home.taxYear,
    district,
    sendTo: FILING[home.county].mail,
    owners: facts.owners,
    home,
    opinion,
    asking,
    reasons: [
      `I protest the ${home.taxYear} value of this property. It is unequal compared with other properties, under Texas Tax Code sections 41.41(a)(2) and 41.43(b)(3).`,
      `The district’s market value is ${wholeDollars(home.marketValue)}. The median value of ${comparables.length} comparable properties, adjusted for land and size with the district’s own numbers, is ${wholeDollars(opinion)}. I ask for ${asking === opinion ? 'that value' : wholeDollars(asking)}.`,
      'Please send me the evidence the district plans to use at least 14 days before the hearing, under section 41.461.',
    ],
    method: [
      `Every number here comes from the district’s own ${home.taxYear} records.`,
      `The homes were chosen by rules, not by their values: the same kind of building (${kind}), the same neighborhood code (${home.neighborhood}), the same building class (${home.class || 'none given'}), living area within ${closeness.sizePercent}%, and built within ${closeness.years} years. ${chosen}`,
      `To compare each one with mine, I took what the district puts on a square foot of its building, multiplied it by my ${squareFeet(home.livingArea)}, and added my own land value of ${wholeDollars(home.landValue)}. That makes up for the difference in land and size.`,
      'The median is the one in the middle, or the average of the two in the middle.',
    ],
    comparables,
  };
}

function describe(home: Comparable, i: number): string {
  return [
    `${i + 1}. ${home.address} (account ${home.account})`,
    `   ${squareFeet(home.livingArea)}, built ${home.yearBuilt}. Building ${wholeDollars(home.buildingValue)}, land ${wholeDollars(home.landValue)}, market value ${wholeDollars(home.marketValue)}.`,
    `   ${perSquareFoot(home.buildingRate)} a square foot. Adjusted value ${wholeDollars(home.adjustedValue)}.`,
  ].join('\n');
}

export function packetText(packet: Packet): string {
  const { home, owners, sendTo } = packet;
  return [
    `NOTICE OF PROTEST, TAX YEAR ${packet.taxYear}`,
    `To:\n${sendTo.join('\n')}`,
    [
      `Property: ${placeOf(home)}`,
      `Account: ${home.account}`,
      `Owner: ${owners.join(', ') || '____________________'}`,
      `District’s market value: ${wholeDollars(home.marketValue)}`,
      `Owner’s opinion of value: ${wholeDollars(packet.asking)}`,
    ].join('\n'),
    ...packet.reasons,
    'Signature: ____________________   Date: __________\nPhone: ____________________   Mailing address: ____________________',
    'HOW THIS WAS WORKED OUT',
    ...packet.method,
    `THIS PROPERTY\n${squareFeet(home.livingArea)}, built ${home.yearBuilt}. Building ${wholeDollars(home.buildingValue)}, land ${wholeDollars(home.landValue)}.`,
    `COMPARABLE PROPERTIES\n${packet.comparables.map(describe).join('\n')}`,
    `Median adjusted value: ${wholeDollars(packet.opinion)}`,
  ].join('\n\n');
}

export interface PreparedPacket extends Packet {
  text: string;
  /** That year's deadline has passed, so it can only show what one looks like. */
  isPractice: boolean;
}
