import { type Light, lightAt, type moonAt, type sunAt } from './sky.ts';

/** Where the sun is, in degrees above the horizon. Any higher, and white words can't be read on the sky. */
const SUNSET = -2;
const DUSK = -6.5;
const MIDNIGHT = -18;
/** The sky is drawn again for each step, so there are only as many as an eye can tell apart. */
const STEPS_PER_DEGREE = 4;

const inSteps = (height: number): number => Math.round(height * STEPS_PER_DEGREE) / STEPS_PER_DEGREE;

/** How low the sun is, by how much of the sunset someone has watched and how far down the page they are. */
export function eveningAt(watched: number, scrolled: number): number {
  const watching = SUNSET + (DUSK - SUNSET) * watched;
  const scrolling = SUNSET + (MIDNIGHT - SUNSET) * scrolled;
  return inSteps(Math.min(watching, scrolling));
}

/** From here on, it's night. */
const NIGHT = -13;
/** Above this, the sky looks the same, so night would seem to wait. */
const LOW_SUN = 4;

/** How low the sun is on its way from where it was into the night. Null when it's night already. */
export function nightfallAt(from: number, share: number): number | null {
  if (from <= NIGHT) return null;
  const start = Math.min(from, LOW_SUN);
  return inSteps(start + (NIGHT - start) * share);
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
