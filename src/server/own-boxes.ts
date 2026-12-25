import { z } from 'zod';
import { FACT_IDS, MOST_BOXES, MOST_PAGES, PAGE_PARTS, SIGNER_PLACES } from '../shared/own-papers.ts';

const part = z.number().int().min(0).max(PAGE_PARTS);
const label = z.string().trim().max(100);

const place = {
  page: z
    .number()
    .int()
    .min(0)
    .max(MOST_PAGES - 1),
  x: part,
  y: part,
  w: part.min(1),
  h: part.min(1),
};

const goes = z.discriminatedUnion('kind', [
  z.strictObject({ kind: z.literal('text'), fact: z.enum(FACT_IDS).nullable(), label }),
  z.strictObject({ kind: z.literal('tick'), label }),
  z.strictObject({ kind: z.enum(['signature', 'initials', 'signed_on']), who: z.enum(SIGNER_PLACES) }),
]);

const box = z
  .strictObject({ id: z.string().regex(/^[\w-]{1,40}$/), ...place, goes })
  .refine(
    ({ x, y, w, h }) => x + w <= PAGE_PARTS && y + h <= PAGE_PARTS,
    'It goes over the edge of the page',
  );

export const boxesInput = z.array(box).max(MOST_BOXES);

export const marksInput = z.array(
  z.strictObject({
    ...place,
    kind: z.enum(['signature', 'initials', 'signed_on']),
    name: z.string(),
    role: z.enum(['Tenant', 'Landlord']),
  }),
);
