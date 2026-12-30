/** What stands for a page. */
export type PageThing =
  | 'door'
  | 'bank'
  | 'envelope'
  | 'house'
  | 'snowflake'
  | 'mailbox'
  | 'receipt'
  | 'jar'
  | 'courthouse'
  | 'calculator'
  | 'bars'
  | 'toolbox'
  | 'sign'
  | 'papers'
  | 'photo'
  | 'week'
  | 'street'
  | 'lightSwitch'
  | 'checklist'
  | 'keys'
  | 'phone';

/** What stands for one thing on a page. */
export type WorkThing =
  | 'sink'
  | 'toilet'
  | 'pipe'
  | 'tank'
  | 'ac'
  | 'bulb'
  | 'fridge'
  | 'padlock'
  | 'garage'
  | 'window'
  | 'paint'
  | 'boards'
  | 'fence'
  | 'tree'
  | 'bug'
  | 'broom'
  | 'bag'
  | 'umbrella'
  | 'car'
  | 'paw'
  | 'boxes'
  | 'clock'
  | 'valve'
  | 'flame'
  | 'bins'
  | 'wifi'
  | 'breaker'
  | 'lid'
  /** The same for everybody, because ypuf doesn't know how anybody looks and must never guess. */
  | 'person';

/** What `Thing` can draw. */
export type ThingName = PageThing | WorkThing;
