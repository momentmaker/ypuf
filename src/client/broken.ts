import type { JobId } from '../shared/repairs.ts';
import { t } from '../shared/translate.ts';
import type { ThingName } from './ui/thing-names.ts';

export interface Trouble {
  /** What somebody taps, in their language. */
  words: string;
  /** What the owner reads. In English, like everything that's kept. */
  title: string;
  job: JobId;
  /** It's water, heat, power, or not safe, so nobody has to think about it. */
  cantWait: boolean;
}

export interface BrokenThing {
  picture: ThingName;
  name: string;
  /** In English, for something that isn't one of the usual troubles. */
  title: string;
  job: JobId;
  troubles: Trouble[];
}

type Rows = [words: string, title: string, about?: { job?: JobId; cantWait?: true }][];

const thing = (picture: ThingName, name: string, title: string, job: JobId, rows: Rows): BrokenThing => ({
  picture,
  name,
  title,
  job,
  troubles: rows.map(([words, says, about = {}]) => ({ words, title: says, job, cantWait: false, ...about })),
});

const NOW = { cantWait: true } as const;

/** What breaks in a home, the most usual first, with what is usually wrong with it. */
export const BROKEN_THINGS: BrokenThing[] = [
  thing('sink', t`Sink`, 'Sink', 'faucet_sink', [
    [t`It leaks`, 'The sink leaks'],
    [t`It’s clogged`, 'The sink is clogged', { job: 'drain' }],
    [t`The faucet drips`, 'The faucet drips'],
    [t`No water comes out`, 'No water comes out of the faucet', NOW],
  ]),
  thing('toilet', t`Toilet`, 'Toilet', 'toilet', [
    [t`It’s clogged`, 'The toilet is clogged'],
    [t`It overflows`, 'The toilet overflows', NOW],
    [t`It leaks`, 'The toilet leaks'],
    [t`It won’t stop running`, 'The toilet won’t stop running'],
  ]),
  thing('pipe', t`Water leak`, 'Water leak', 'pipe_leak', [
    [t`From the ceiling`, 'Water comes from the ceiling', NOW],
    [t`From a wall`, 'Water comes out of a wall', NOW],
    [t`From a pipe`, 'A pipe leaks', NOW],
    [t`Water on the floor`, 'There’s water on the floor', NOW],
  ]),
  thing('tank', t`Hot water`, 'Hot water', 'water_heater_repair', [
    [t`No hot water`, 'There’s no hot water', NOW],
    [t`Not hot enough`, 'The water doesn’t get hot enough'],
    [t`The water heater leaks`, 'The water heater leaks', NOW],
  ]),
  thing('ac', t`Heat or AC`, 'Heat or AC', 'ac_repair', [
    [t`No heat`, 'There’s no heat', NOW],
    [t`No cool air`, 'The AC doesn’t cool', NOW],
    [t`It drips`, 'The AC drips'],
    [t`It’s too loud`, 'The heat or AC is too loud'],
  ]),
  thing('bulb', t`Power or lights`, 'Power or lights', 'electrical', [
    [t`No power`, 'There’s no power', NOW],
    [t`Sparks, or it smells burnt`, 'There are sparks, or it smells burnt', NOW],
    [t`An outlet doesn’t work`, 'An outlet doesn’t work'],
    [t`A light doesn’t work`, 'A light doesn’t work'],
    [t`The smoke alarm beeps`, 'The smoke alarm beeps'],
  ]),
  thing('fridge', t`Appliance`, 'Appliance', 'appliance_repair', [
    [t`Fridge`, 'The fridge doesn’t work'],
    [t`Stove or oven`, 'The stove or oven doesn’t work'],
    [t`Dishwasher`, 'The dishwasher doesn’t work'],
    [t`Washer or dryer`, 'The washer or dryer doesn’t work'],
    [t`Garbage disposal`, 'The garbage disposal doesn’t work'],
  ]),
  thing('padlock', t`Door or lock`, 'Door or lock', 'door', [
    [t`A door won’t lock`, 'A door won’t lock', { job: 'lock', cantWait: true }],
    [t`The key doesn’t work`, 'The key doesn’t work', { job: 'lock', cantWait: true }],
    [t`A door sticks`, 'A door sticks'],
    [t`The garage door is stuck`, 'The garage door is stuck', { job: 'garage_door' }],
  ]),
  thing('window', t`Window`, 'Window', 'window', [
    [t`The glass is broken`, 'The glass in a window is broken', NOW],
    [t`It won’t lock`, 'A window won’t lock', NOW],
    [t`It won’t open or close`, 'A window won’t open or close'],
    [t`The screen is torn`, 'A window screen is torn'],
  ]),
  thing('bug', t`Bugs or mice`, 'Bugs or mice', 'pest', [
    [t`Roaches`, 'There are roaches'],
    [t`Ants`, 'There are ants'],
    [t`Mice or rats`, 'There are mice or rats'],
    [t`Wasps`, 'There are wasps'],
  ]),
  thing('tree', t`Outside`, 'Outside', 'yard_tree', [
    [t`The roof leaks`, 'The roof leaks', { job: 'roof_repair', cantWait: true }],
    [t`The fence is broken`, 'The fence is broken', { job: 'fence' }],
    [t`A tree or a branch fell`, 'A tree or a branch fell'],
    [t`The yard`, 'The yard needs work'],
  ]),
];

interface Told {
  /** Null when none of the pictures fit. */
  thing: BrokenThing | null;
  /** Null when it isn't one of the usual troubles. */
  trouble: Trouble | null;
  typed: string;
}

export function reportOf({ thing, trouble, typed }: Told): { title: string; job?: JobId } {
  if (trouble) return { title: trouble.title, job: trouble.job };
  if (thing) return { title: `${thing.title}: ${typed.trim()}`, job: thing.job };
  return { title: typed.trim() };
}
