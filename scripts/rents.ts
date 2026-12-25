import { mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { z } from 'zod';

/**
 * Fetches HUD's Small Area Fair Market Rents for every ZIP code into public/rents, one file for each first two digits.
 * HUD puts out new ones every October: pnpm rents
 */
const TABLE =
  'https://services.arcgis.com/VTyQ9soqVukalItT/arcgis/rest/services/HUD_PDR_Small_Area_Fair_Market_Rents/FeatureServer/1';
const FOLDER = join(import.meta.dirname, '..', 'public', 'rents');
const PAGE = 1000;
const AT_ONCE = 4;
const BEDROOMS = [0, 1, 2, 3, 4] as const;

const rent = z.number().int().positive();
const Row = z.object({
  ID: z.string().regex(/^\d{5}$/),
  SAFMR_0BR: rent,
  SAFMR_1BR: rent,
  SAFMR_2BR: rent,
  SAFMR_3BR: rent,
  SAFMR_4BR: rent,
});
const Page = z.object({ features: z.array(z.object({ attributes: Row })) });
const About = z.object({ editingInfo: z.object({ dataLastEditDate: z.number() }) });
const Count = z.object({ count: z.number().int().positive() });

async function ask<Shape extends z.ZodType>(
  path: string,
  query: Record<string, string>,
  shape: Shape,
): Promise<z.infer<Shape>> {
  const response = await fetch(`${TABLE}${path}?${new URLSearchParams({ ...query, f: 'json' })}`);
  if (!response.ok) throw new Error(`HUD's service answered ${response.status}`);
  return shape.parse(await response.json());
}

const everything = { where: '1=1' };

const readPage = (offset: number) =>
  ask(
    '/query',
    {
      ...everything,
      outFields: Object.keys(Row.shape).join(),
      orderByFields: 'OBJECTID',
      resultOffset: String(offset),
      resultRecordCount: String(PAGE),
    },
    Page,
  );

/** The numbers of a year come out in the October before it. */
function fiscalYear(editedAt: number): number {
  const day = new Date(editedAt);
  return day.getUTCFullYear() + (day.getUTCMonth() >= 9 ? 1 : 0);
}

const { editingInfo } = await ask('', {}, About);
const { count } = await ask('/query', { ...everything, returnCountOnly: 'true' }, Count);
const rents = new Map<string, number[]>();
for (let offset = 0; offset < count; offset += PAGE * AT_ONCE) {
  const pages = await Promise.all(Array.from({ length: AT_ONCE }, (_, i) => readPage(offset + i * PAGE)));
  for (const { attributes } of pages.flatMap(({ features }) => features)) {
    rents.set(
      attributes.ID,
      BEDROOMS.map((bedrooms) => attributes[`SAFMR_${bedrooms}BR`]),
    );
  }
}

const year = fiscalYear(editingInfo.dataLastEditDate);
mkdirSync(FOLDER, { recursive: true });
const areas = Map.groupBy([...rents].toSorted(), ([zip]) => zip.slice(0, 2));
for (const [area, zips] of areas) {
  const lines = zips.map(([zip, amounts]) => `"${zip}":${JSON.stringify(amounts)}`);
  writeFileSync(join(FOLDER, `${area}.json`), `{"year":${year},"rents":{\n${lines.join(',\n')}\n}}\n`);
}
console.log(`${rents.size} ZIP codes for ${year}, in ${areas.size} files`);
