import { addDemoAccount, type DemoBase, homeOf, markReady } from './account.ts';
import type { Place } from './copy.ts';
import { moveInNeighbors } from './neighbors.ts';
import { openStage } from './stage.ts';
import { tellStory } from './story.ts';

interface Sample extends Place {
  createdAt: string;
}

async function newestSample(db: D1Database): Promise<Sample | null> {
  const row = await db
    .prepare(
      `SELECT user_id AS userId, created_at AS createdAt FROM demo_accounts
       WHERE kind = 'sample' AND is_ready = 1 ORDER BY created_at DESC LIMIT 1`,
    )
    .first<{ userId: string; createdAt: string }>();
  return row && { ...(await homeOf(db, row.userId)), createdAt: row.createdAt };
}

/** The account every visitor gets a copy of. */
export async function sampleFor(base: DemoBase): Promise<Place> {
  return (await newestSample(base.db)) ?? makeSample(base);
}

/** Makes a new one each day, because everything in it happened some days ago or is due in a few. */
export async function refreshSample(base: DemoBase): Promise<void> {
  const newest = await newestSample(base.db);
  if (newest?.createdAt.slice(0, 10) !== base.now.toISOString().slice(0, 10)) await makeSample(base);
}

async function makeSample(base: DemoBase): Promise<Place> {
  await moveInNeighbors(base);
  const place = await addDemoAccount(base, 'sample', 'Sam Rivera');
  await tellStory(openStage(base, place));
  await markReady(base, place);
  return place;
}
