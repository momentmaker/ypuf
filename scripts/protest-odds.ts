/**
 * Works out how protests went in Williamson County, for the table in src/server/taxes/odds.ts.
 * Run it once a year, after the county's results are in: node scripts/protest-odds.ts
 *
 * The county's values are from after the protests, so every home is first put back to the value on its notice.
 * Then each protest gets the same comparison an owner would have seen before filing.
 */
import { buildCase } from '../src/server/taxes/case.ts';
import { type CountyHome, USUAL_TAX_RATE } from '../src/shared/taxes.ts';
import { downloadRows, downloadWilliamson, readWilliamson, type SourceRow } from './counties/williamson.ts';

const APPEALS = 'yfdh-r8zz';
const DID_NOT_SHOW_UP = 'PFNS1';
/** Smaller changes are rounding. */
const LOWERED = 0.999;
const GAPS = [
  { from: 10, to: Number.POSITIVE_INFINITY },
  { from: 3, to: 10 },
  { from: 0, to: 3 },
  { from: Number.NEGATIVE_INFINITY, to: 0 },
];

interface Result {
  gapPercent: number;
  before: number;
  after: number;
}

const kindOf = ({ neighborhood, building, class: grade }: CountyHome) =>
  [neighborhood, building, grade].join('|');
const percent = (share: number) => Math.round(share * 1000) / 10;

function atNotice(home: CountyHome, appeal: SourceRow | undefined): CountyHome {
  const notice = Math.round(Number(appeal?.fnoticevalue ?? 0));
  if (notice <= home.landValue) return home;
  return { ...home, marketValue: notice, appraisedValue: notice, buildingValue: notice - home.landValue };
}

function report(results: Result[]): void {
  for (const { from, to } of GAPS) {
    const some = results.filter(({ gapPercent }) => gapPercent >= from && gapPercent < to);
    const cuts = some
      .map(({ before, after }) => after / before)
      .filter((share) => share < LOWERED)
      .map((share) => percent(1 - share))
      .sort((a, b) => a - b);
    const at = (part: number) => cuts[Math.floor(cuts.length * part)];
    console.log(
      `Gap ${from}% to ${to}%: ${some.length} protests, ${Math.round((100 * cuts.length) / some.length)}% lowered, ` +
        `usually by ${at(0.5)}% (half of them ${at(0.25)}% to ${at(0.75)}%)`,
    );
  }
}

const [tables, appeals, byOwners] = await Promise.all([
  downloadWilliamson('certified'),
  downloadRows(APPEALS, ['quickrefid', 'fnoticevalue'], 'fnoticevalue > 0'),
  downloadRows(
    APPEALS,
    ['quickrefid', 'finaltotal', 'appealstatuscode'],
    "agentpartyname IS NULL AND baseappealstatus = 'C' AND finaltotal > 0",
  ),
]);
const { roll, parcels } = readWilliamson(tables, 'certified');
const appealOf = new Map(appeals.map((row) => [row.quickrefid, row]));
const homes = new Map(
  parcels.map((parcel) => {
    const home = { ...parcel, county: roll.county, taxYear: roll.taxYear };
    return [
      parcel.account,
      { ...atNotice(home, appealOf.get(parcel.account)), isHomestead: parcel.isHomestead },
    ];
  }),
);
const neighbors = Map.groupBy(homes.values(), kindOf);

const protests = [...new Map(byOwners.map((row) => [row.quickrefid, row])).values()].filter(
  ({ quickrefid }) => homes.get(quickrefid ?? '')?.isHomestead === false,
);
const cameThrough = protests.filter(({ appealstatuscode }) => appealstatuscode !== DID_NOT_SHOW_UP);
console.log(
  `${roll.taxYear}: ${protests.length} protests by owners of homes without a homestead exemption. ` +
    `${protests.length - cameThrough.length} did not show up.`,
);
report(
  cameThrough.flatMap(({ quickrefid, finaltotal }) => {
    const home = homes.get(quickrefid ?? '');
    if (!home) return [];
    const { gapPercent } = buildCase(home, neighbors.get(kindOf(home)) ?? [], USUAL_TAX_RATE);
    return gapPercent === null ? [] : [{ gapPercent, before: home.marketValue, after: Number(finaltotal) }];
  }),
);
