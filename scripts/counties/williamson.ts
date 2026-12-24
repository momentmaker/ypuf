import type { ParcelBuilding } from '../../src/shared/taxes.ts';
import type { Offer } from './newest.ts';
import { isUsable, onePerAccount, type Parcel, type Roll } from './parcel.ts';

/** Datasets on the district's open data site, https://data.wcad.org. */
const PROPERTIES = { preliminary: '553d-hn26', certified: 'ai3c-c9pf' };
const BUILDINGS = 'cvyp-ab5t';
const EXEMPTIONS = 'nbn7-h4pp';
const FINAL_VALUES = '2a8c-uwfx';
const ROWS_PER_PAGE = 50_000;

/** Only these columns are ever asked for, so no owner's name or address leaves the district's site. */
const PROPERTY_COLUMNS = [
  'propertyid',
  'quickrefid',
  'tax_year',
  'streetnumber',
  'streetdirectional',
  'streetname',
  'streetsuffix',
  'streetsuffixdirectional',
  'unitnumber',
  'city',
  'zip',
  'neighborhoodcode',
  'totalsqftlivingarea',
  'totallandmktvalue',
  'totalimpmktvalue',
  'totalpropmktvalue',
  'totalassessedvalue',
  'datadate',
];

const BUILDING_OF_CODE: Record<string, ParcelBuilding> = {
  A1: 'house',
  A2: 'manufactured',
  A5: 'manufactured',
  A8: 'condo',
  A9: 'townhouse',
  B1: 'apartments',
  B2: 'duplex',
  B4: 'three_or_more',
  E1: 'rural',
};

/** The site leaves a column out of a row when it is empty. */
export type SourceRow = Record<string, string | undefined>;

export interface WilliamsonTables {
  properties: SourceRow[];
  buildings: SourceRow[];
  homesteads: SourceRow[];
  lastYear: SourceRow[];
}

const wholeDollars = (text: string | undefined): number => Math.round(Number(text ?? 0));

export function readProperty(
  row: SourceRow,
  building: SourceRow | undefined,
  lastYearValue: number | null,
  isHomestead: boolean,
): Parcel | null {
  const kind = BUILDING_OF_CODE[building?.fsptb ?? ''];
  if (!kind || !building || !row.quickrefid) return null;
  const parcel: Parcel = {
    account: row.quickrefid,
    address: [
      row.streetnumber,
      row.streetdirectional,
      row.streetname,
      row.streetsuffix,
      row.streetsuffixdirectional,
      row.unitnumber && `# ${row.unitnumber}`,
    ]
      .filter(Boolean)
      .join(' '),
    city: row.city ?? null,
    zip: row.zip?.slice(0, 5) ?? null,
    building: kind,
    neighborhood: row.neighborhoodcode ?? '',
    class: building.segclass ?? '',
    livingArea: wholeDollars(row.totalsqftlivingarea),
    yearBuilt: Number(building.actyrbuilt ?? 0) || null,
    landValue: wholeDollars(row.totallandmktvalue),
    buildingValue: wholeDollars(row.totalimpmktvalue),
    marketValue: wholeDollars(row.totalpropmktvalue),
    appraisedValue: wholeDollars(row.totalassessedvalue),
    lastYearValue,
    isHomestead,
  };
  return isUsable(parcel) ? parcel : null;
}

export function readWilliamson(
  { properties, buildings, homesteads, lastYear }: WilliamsonTables,
  stage: Roll['stage'],
): { roll: Roll; parcels: Parcel[] } {
  const years = new Set(properties.map((row) => row.tax_year));
  const [taxYear] = years;
  if (years.size !== 1 || !taxYear) {
    throw new Error(`Expected one tax year, but found ${[...years].join(', ') || 'none'}`);
  }
  // A home with several parts has a line for each. The first one is the main building.
  const buildingOf = new Map(buildings.toReversed().map((row) => [row.quickrefid, row]));
  const isHomestead = new Set(homesteads.map((row) => row.propertyid));
  const valueBefore = new Map(lastYear.map((row) => [row.propertyid, wholeDollars(row.finaltotal)]));
  const parcels = properties.flatMap(
    (row) =>
      readProperty(
        row,
        buildingOf.get(row.quickrefid),
        valueBefore.get(row.propertyid) || null,
        isHomestead.has(row.propertyid),
      ) ?? [],
  );
  const asOf =
    properties
      .map((row) => row.datadate?.slice(0, 10) ?? '')
      .sort()
      .at(-1) ?? '';
  return {
    roll: { county: 'williamson', taxYear: Number(taxYear), stage, asOf },
    parcels: onePerAccount(parcels),
  };
}

export async function downloadRows(dataset: string, columns: string[], where: string): Promise<SourceRow[]> {
  const rows: SourceRow[] = [];
  for (;;) {
    const query = new URLSearchParams({
      $select: columns.join(','),
      $where: where,
      $order: ':id',
      $limit: String(ROWS_PER_PAGE),
      $offset: String(rows.length),
    });
    const response = await fetch(`https://data.wcad.org/resource/${dataset}.json?${query}`);
    if (!response.ok) throw new Error(`data.wcad.org answered ${response.status} for ${dataset}`);
    const page = (await response.json()) as SourceRow[];
    rows.push(...page);
    if (page.length < ROWS_PER_PAGE) return rows;
  }
}

async function readOffer(stage: Roll['stage']): Promise<Offer> {
  const columns = 'max(tax_year) AS year, max(datadate) AS changed';
  const response = await fetch(`https://data.wcad.org/resource/${PROPERTIES[stage]}.json?$select=${columns}`);
  if (!response.ok) throw new Error(`data.wcad.org answered ${response.status} for ${PROPERTIES[stage]}`);
  const [row] = (await response.json()) as SourceRow[];
  const taxYear = Number(row?.year);
  if (!Number.isInteger(taxYear) || !row?.changed) {
    throw new Error(`data.wcad.org names no tax year or day for ${PROPERTIES[stage]}`);
  }
  return { stage, taxYear, asOf: row.changed.slice(0, 10) };
}

export const offersOfWilliamson = (): Promise<Offer[]> =>
  Promise.all((['preliminary', 'certified'] as const).map(readOffer));

export async function downloadWilliamson(stage: Roll['stage']): Promise<WilliamsonTables> {
  const [properties, buildings, homesteads, finalValues] = await Promise.all([
    downloadRows(
      PROPERTIES[stage],
      PROPERTY_COLUMNS,
      "propertystatuscode = 'A' AND streetnumber IS NOT NULL",
    ),
    downloadRows(BUILDINGS, ['quickrefid', 'segclass', 'actyrbuilt', 'fsptb'], 'fsptb IS NOT NULL'),
    downloadRows(
      EXEMPTIONS,
      ['propertyid'],
      "exemptiontypedescription = 'Homestead' AND exemptionstatusdescription = 'Active'",
    ),
    downloadRows(FINAL_VALUES, ['propertyid', 'adhoctaxyear', 'finaltotal'], 'finaltotal > 0'),
  ]);
  const yearBefore = String(Number(properties[0]?.tax_year) - 1);
  const lastYear = finalValues.filter((row) => row.adhoctaxyear === yearBefore);
  return { properties, buildings, homesteads, lastYear };
}
