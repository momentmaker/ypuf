import { fromCents, toCents } from '../../shared/money.ts';
import {
  type CountyHome,
  type CountyId,
  type CountyRoll,
  type PropertyTaxes,
  type Protest,
  type RecordMatch,
  USUAL_TAX_RATE,
} from '../../shared/taxes.ts';
import { atNoticeValue, buildCase } from './case.ts';
import { seasonOf } from './deadline.ts';
import { findHome } from './match.ts';
import {
  findByAccount,
  findCandidates,
  findNeighbors,
  homesteadsAmong,
  keyOf,
  loadRolls,
} from './parcels.ts';

export const COVERED_STATE = 'TX';

export interface TaxProperty {
  propertyId: string;
  clusterId: string;
  street: string;
  city: string;
  state: string;
  zip: string;
  nickname: string | null;
  county: CountyId | null;
  account: string | null;
  taxRate: number | null;
  /** 0, or 1. Null when nothing was ever set. */
  lenderPays: number | null;
  protestsJson: string;
}

type ProtestRow = Omit<Protest, 'noticeValue' | 'opinionValue' | 'resultValue'> & {
  noticeCents: number | null;
  opinionCents: number | null;
  resultCents: number | null;
};

/** Add a WHERE after it. `p` is the property. */
export const SELECT_TAX_PROPERTY = `
  SELECT p.id AS propertyId, p.cluster_id AS clusterId, p.street, p.city, p.state, p.zip, p.nickname,
         s.county, s.county_account AS account, s.tax_rate AS taxRate, s.lender_pays AS lenderPays,
         (SELECT json_group_array(json_object(
             'id', id, 'clusterId', cluster_id, 'propertyId', property_id, 'taxYear', tax_year, 'status', status,
             'noticeDate', notice_date, 'noticeCents', notice_value_cents, 'opinionCents', opinion_value_cents,
             'filedOn', filed_on, 'hearingAt', hearing_at, 'resultCents', result_value_cents, 'notes', notes,
             'createdAt', created_at, 'updatedAt', updated_at) ORDER BY tax_year DESC)
          FROM protests WHERE property_id = p.id) AS protestsJson
  FROM properties p LEFT JOIN tax_settings s ON s.property_id = p.id`;

const amountOf = (cents: number | null): string | null => (cents === null ? null : fromCents(cents));

function readProtests(json: string): Protest[] {
  return (JSON.parse(json) as ProtestRow[]).map(({ noticeCents, opinionCents, resultCents, ...protest }) => ({
    ...protest,
    noticeValue: amountOf(noticeCents),
    opinionValue: amountOf(opinionCents),
    resultValue: amountOf(resultCents),
  }));
}

/** The county works in whole dollars. */
export const toWholeDollars = (amount: string): number => Math.round(toCents(amount) / 100);

interface Located {
  match: RecordMatch;
  home: CountyHome | null;
  choices: CountyHome[];
}

/** A chosen home wins. When the county no longer has it, the address is all there is to go by. */
async function locate(counties: D1Database, properties: readonly TaxProperty[]): Promise<Located[]> {
  const chosen = properties.map(({ county, account }) => ({
    county: county ?? 'travis',
    account: account ?? '',
  }));
  const [byAccount, candidates] = await Promise.all([
    findByAccount(counties, chosen),
    findCandidates(counties, properties),
  ]);
  return properties.map((property, i): Located => {
    const [home] = byAccount[i] ?? [];
    if (home) return { match: 'chosen', home, choices: [] };
    if (property.state !== COVERED_STATE) return { match: 'not_covered', home: null, choices: [] };
    const found = findHome(property, candidates[i] ?? []);
    if (found.kind === 'matched') return { match: 'matched', home: found.home, choices: [] };
    return { match: found.kind, home: null, choices: found.kind === 'choose' ? found.choices : [] };
  });
}

/** Which home each property is in the county's records. Null when that isn't clear. */
export async function homesOf(
  counties: D1Database | null,
  properties: readonly TaxProperty[],
): Promise<(CountyHome | null)[]> {
  if (!counties) return properties.map(() => null);
  return (await locate(counties, properties)).map(({ home }) => home);
}

interface CountyFacts {
  located: Located;
  roll: CountyRoll | null;
  neighbors: CountyHome[];
  hasHomestead: boolean;
}

function describe(property: TaxProperty, facts: CountyFacts, today: string): PropertyTaxes {
  const { county: _, account: __, taxRate, lenderPays, protestsJson, ...place } = property;
  const { located, roll, neighbors, hasHomestead } = facts;
  const protests = readProtests(protestsJson);
  const rate = taxRate ?? USUAL_TAX_RATE;
  const thisYear = protests.find((protest) => protest.taxYear === roll?.taxYear);
  const noticeValue = thisYear?.noticeValue ? toWholeDollars(thisYear.noticeValue) : null;
  return {
    ...place,
    match: located.match,
    choices: located.choices,
    taxRate: rate,
    isUsualTaxRate: taxRate === null,
    lenderPays: lenderPays === 1,
    hasHomestead,
    roll,
    season: roll && seasonOf(roll.taxYear, today, thisYear?.noticeDate ?? null),
    case: located.home && buildCase(atNoticeValue(located.home, noticeValue), neighbors, rate),
    protests,
  };
}

/** Where each property stands with its county: which home it is there, and whether similar homes are valued lower. */
export async function readTaxes(
  counties: D1Database | null,
  rolls: readonly CountyRoll[],
  properties: readonly TaxProperty[],
  today: string,
): Promise<PropertyTaxes[]> {
  if (!counties || rolls.length === 0) {
    const located: Located = { match: 'no_data', home: null, choices: [] };
    const nothing = { located, roll: null, neighbors: [], hasHomestead: false };
    return properties.map((property) => describe(property, nothing, today));
  }
  const located = await locate(counties, properties);
  const homes = located.flatMap(({ home }) => home ?? []);
  const [neighbors, homesteads] = await Promise.all([
    findNeighbors(counties, homes),
    homesteadsAmong(counties, homes),
  ]);
  const neighborsOf = new Map(homes.map((home, i) => [keyOf(home), neighbors[i] ?? []]));
  return properties.map((property, i) => {
    const here = located[i] ?? { match: 'not_found', home: null, choices: [] };
    const key = here.home && keyOf(here.home);
    const facts: CountyFacts = {
      located: here,
      roll: rolls.find((roll) => roll.county === here.home?.county) ?? null,
      neighbors: (key && neighborsOf.get(key)) || [],
      hasHomestead: key !== null && homesteads.has(key),
    };
    return describe(property, facts, today);
  });
}

export async function readRolls(counties: D1Database | null): Promise<CountyRoll[]> {
  return counties ? loadRolls(counties) : [];
}
