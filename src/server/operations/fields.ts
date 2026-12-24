import { z } from 'zod';
import { CATEGORIES, CATEGORY_IDS } from '../../shared/categories.ts';
import { COLOR_PATTERN, HOUSE_STYLES, SIDINGS, TREES } from '../../shared/house.ts';
import { AMOUNT_PATTERN, toCents } from '../../shared/money.ts';

const NO_CONTROL_CHARACTERS = /^\P{Cc}*$/u;

export const id = z.uuid();

/** People's ids come from the sign-in library, which does not use UUIDs. */
export const userId = z.string().min(1).max(64);

export const line = (max: number) =>
  z.string().trim().min(1).max(max).regex(NO_CONTROL_CHARACTERS, 'Must be a single line of text');

/** A room, or a part of a home such as "Outside". */
export const room = line(60);

export const paragraph = z.string().trim().min(1).max(5000);

/** Never anything but a website, because it is shown as a link. */
export const webAddress = z
  .url({ protocol: /^https?$/, message: 'Use the full address of the post, starting with https://' })
  .max(2000);

export const date = z.iso.date().describe('YYYY-MM-DD');

export const year = z.number().int().min(1900).max(2200);

export const price = z
  .string()
  .regex(AMOUNT_PATTERN, 'Use dollars such as "1250.00", without $ or commas')
  .describe('Dollars as text, such as "1250.00"');

export const positivePrice = price.refine(
  (value) => !AMOUNT_PATTERN.test(value) || toCents(value) > 0,
  'Must be more than zero',
);

export const amount = price
  .refine((value) => !AMOUNT_PATTERN.test(value) || toCents(value) !== 0, 'Must not be zero')
  .describe('Dollars as text, such as "45.10". Negative for a refund.');

export const category = z
  .enum(CATEGORY_IDS)
  .describe(CATEGORY_IDS.map((name) => `${name}: ${CATEGORIES[name].covers}`).join('. '));

/** The owner's own word for an expense. */
export const expenseName = line(80);

const color = z.string().regex(COLOR_PATTERN, 'Use a lowercase color such as #e2cfa8');

export const house = z
  .strictObject({
    style: z.enum(HOUSE_STYLES).describe('two_story is a typical suburban house with a garage'),
    walls: color,
    roof: color,
    door: color,
    trees: z
      .enum(TREES)
      .describe('oak stands for any broad tree, cypress for any narrow one, agave for any desert plant'),
    siding: z
      .enum(SIDINGS)
      .optional()
      .describe('What the walls are made of. smooth is stucco. Boards when left out.'),
    hasFence: z.boolean().optional().describe('Whether there is a picket fence in front'),
  })
  .describe(
    "How the property is drawn on the owner's home screen, which shows their houses on one street. When you have a photo of the front, choose the closest style and the real colors as they look in daylight.",
  );
