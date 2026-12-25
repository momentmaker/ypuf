import { type Box, FACTS, type Goes, PAGE_PARTS, type SignerPlace } from '../shared/own-papers.ts';
import { t } from '../shared/translate.ts';

export type Tool = 'text' | 'tick' | 'signature' | 'initials' | 'signed_on';

export const TOOLS: Record<Tool, string> = {
  text: t`Words`,
  tick: t`Tick`,
  signature: t`Signature`,
  initials: t`Initials`,
  signed_on: t`Date signed`,
};

export const SIGNERS: Record<SignerPlace, string> = {
  tenant1: t`Tenant 1`,
  tenant2: t`Tenant 2`,
  tenant3: t`Tenant 3`,
  tenant4: t`Tenant 4`,
  landlord1: t`Landlord`,
  landlord2: t`Second landlord`,
};

/** In points. */
const SIZES: Record<Tool, { width: number; height: number }> = {
  text: { width: 150, height: 15 },
  tick: { width: 12, height: 12 },
  signature: { width: 200, height: 26 },
  initials: { width: 44, height: 16 },
  signed_on: { width: 110, height: 15 },
};

/** In parts of a page. Smaller than this, nobody can take hold of it. */
const LEAST = 60;

interface Point {
  x: number;
  y: number;
}

const within = (value: number, least: number, most: number): number =>
  Math.round(Math.min(Math.max(value, least), Math.max(least, most)));

/** What a box is called on the page, in as few words as fit. */
export function nameOfBox({ goes }: Box): string {
  if (goes.kind === 'text') return goes.fact ? FACTS[goes.fact] : goes.label || t`Something to type`;
  if (goes.kind === 'tick') return goes.label || t`Tick`;
  return `${TOOLS[goes.kind]}, ${SIGNERS[goes.who]}`;
}

const startsAs = (tool: Tool): Goes => {
  if (tool === 'text') return { kind: 'text', fact: null, label: '' };
  if (tool === 'tick') return { kind: 'tick', label: '' };
  return { kind: tool, who: 'tenant1' };
};

/** Stands where somebody tapped, the way words stand on a line. */
export function newBox(
  tool: Tool,
  page: number,
  at: Point,
  { width, height }: { width: number; height: number },
): Box {
  const w = Math.round((SIZES[tool].width / width) * PAGE_PARTS);
  const h = Math.round((SIZES[tool].height / height) * PAGE_PARTS);
  const box = { id: crypto.randomUUID(), page, x: 0, y: 0, w, h, goes: startsAs(tool) };
  return movedBy(box, { x: tool === 'tick' ? at.x - w / 2 : at.x, y: at.y - h });
}

export const movedBy = (box: Box, { x, y }: Point): Box => ({
  ...box,
  x: within(box.x + x, 0, PAGE_PARTS - box.w),
  y: within(box.y + y, 0, PAGE_PARTS - box.h),
});

export const sizedBy = (box: Box, { x, y }: Point): Box => ({
  ...box,
  w: within(box.w + x, LEAST, PAGE_PARTS - box.x),
  h: within(box.h + y, LEAST, PAGE_PARTS - box.y),
});

/** One just like it, a line further down. */
export const copyOf = (box: Box): Box =>
  movedBy({ ...box, id: crypto.randomUUID() }, { x: 0, y: Math.round(box.h * 1.6) });
