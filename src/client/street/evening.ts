import { type Light, lightAt, type moonAt, type sunAt } from './sky.ts';

/** Where the sun is, in degrees above the horizon. Any higher, and white words can't be read on the sky. */
const SUNSET = -2;
const DUSK = -6.5;
const MIDNIGHT = -18;
/** The sky is drawn again for each step, so there are only as many as an eye can tell apart. */
const STEPS_PER_DEGREE = 4;

/** How low the sun is, by how much of the sunset someone has watched and how far down the page they are. */
export function eveningAt(watched: number, scrolled: number): number {
  const watching = SUNSET + (DUSK - SUNSET) * watched;
  const scrolling = SUNSET + (MIDNIGHT - SUNSET) * scrolled;
  return Math.round(Math.min(watching, scrolling) * STEPS_PER_DEGREE) / STEPS_PER_DEGREE;
}

interface EveningSky {
  light: Light;
  sun: ReturnType<typeof sunAt>;
  moon: ReturnType<typeof moonAt>;
}

export function eveningSky(height: number): EveningSky {
  return {
    light: lightAt(height),
    sun: { height, hourAngle: 60 },
    moon: { height: 44, hourAngle: 40, phase: 0.13 },
  };
}
