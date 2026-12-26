import { inEnglish } from '../own-papers.ts';
import type { ProofRoom } from '../proof.ts';
import type { Block, Paper, PaperPhoto, Side, Sides } from './paper.ts';

interface Walk {
  address: string;
  tenants: string[];
  landlord: string;
  /** The day they moved in, also when they renewed since. */
  startsOn: string;
  rooms: ProofRoom[];
}

type Then = ProofRoom['in'];

const isEmpty = ({ note, photos }: Then): boolean => note === null && photos.length === 0;

const sideOf = (title: string, { note, photos }: Then): Side => ({
  title,
  text: note ?? (photos.length === 0 ? 'Nothing noted' : ''),
  photos,
});

/** A room on the first day and on the last one, next to each other. */
export const beforeAndAfter = ({ room, in: before, out: after }: ProofRoom): Sides => ({
  kind: 'sides',
  about: room,
  sides: [sideOf('Move-in', before), sideOf('Move-out', after)],
});

const blocksOf = (room: string, { note, photos }: Then): Block[] => [
  { kind: 'heading', text: room },
  ...(note === null ? [] : [{ kind: 'text' as const, text: note }]),
  ...(photos.length === 0 ? [] : [{ kind: 'photos' as const, room, photos }]),
];

/** The rooms on one day. The same day under every photo would only be something more to read, so it's said once. */
function onOneDay(rooms: { room: string; then: Then }[]): { day: string | null; blocks: Block[] } {
  const days = new Set(rooms.flatMap(({ then }) => then.photos.map(({ words }) => words)));
  const [first] = days;
  const day = days.size === 1 && first !== undefined ? first : null;
  const short = ({ id, words }: PaperPhoto): PaperPhoto => ({ id, words: day === null ? words : '' });
  return {
    day,
    blocks: rooms.flatMap(({ room, then }) =>
      blocksOf(room, { ...then, photos: then.photos.map((photo) => short(photo)) }),
    ),
  };
}

const signaturesOf = ({ tenants, landlord }: Walk): Block => ({
  kind: 'signatures',
  people: [...tenants.map((name) => ({ name, role: 'Tenant' })), { name: landlord, role: 'Landlord' }],
});

const photoRow = (day: string | null): [string, string][] => (day === null ? [] : [['Photos', day]]);

/** What each room looks like when the tenants move in. Short, because the photos say it. */
export function moveInPaper(walk: Walk): Paper {
  const { day, blocks } = onOneDay(
    walk.rooms.flatMap(({ room, in: then }) => (isEmpty(then) ? [] : [{ room, then }])),
  );
  return {
    title: 'Move-in condition',
    blocks: [
      {
        kind: 'facts',
        rows: [['The home', walk.address], ['First day', inEnglish(walk.startsOn)], ...photoRow(day)],
      },
      {
        kind: 'text',
        text: 'This is what the home looks like when Tenant moves in. Everyone who signs agrees, together with what Tenant adds.',
      },
      ...blocks,
      signaturesOf(walk),
    ],
  };
}

const NOT_ABOUT_MONEY =
  'Everyone who signs agrees with that, together with what Tenant adds. It doesn’t say who pays for anything.';

interface MoveOut extends Walk {
  movedOutOn: string;
  /** What the tenants wrote when they signed for the first day. */
  added: { name: string; note: string }[];
}

/** What each room looked like on the last day, next to the first one. Only rooms with something from the last day. */
export function moveOutPaper(walk: MoveOut): Paper {
  const rooms = walk.rooms.filter(({ out }) => !isEmpty(out));
  const added = walk.added.flatMap(({ name, note }): Block[] => [
    { kind: 'heading', text: `Added by ${name} at move-in` },
    { kind: 'text', text: note },
  ]);
  const dates: [string, string][] = [
    ['The home', walk.address],
    ['Moved in', inEnglish(walk.startsOn)],
    ['Moved out', inEnglish(walk.movedOutOn)],
  ];
  if (rooms.every((room) => isEmpty(room.in))) {
    const { day, blocks } = onOneDay(rooms.map(({ room, out: then }) => ({ room, then })));
    return {
      title: 'Move-out condition',
      blocks: [
        { kind: 'facts', rows: [...dates, ...photoRow(day)] },
        { kind: 'text', text: `This is what the home looked like when Tenant moved out. ${NOT_ABOUT_MONEY}` },
        ...added,
        ...blocks,
        signaturesOf(walk),
      ],
    };
  }
  return {
    title: 'Move-out condition',
    blocks: [
      { kind: 'facts', rows: dates },
      {
        kind: 'text',
        text: `This is what the home looked like when Tenant moved in, and when Tenant moved out. ${NOT_ABOUT_MONEY}`,
      },
      ...added,
      ...rooms.flatMap((room): Block[] => [{ kind: 'heading', text: room.room }, beforeAndAfter(room)]),
      signaturesOf(walk),
    ],
  };
}

const photosOf = (block: Block): PaperPhoto[] => {
  if (block.kind === 'photos') return block.photos;
  return block.kind === 'sides' ? block.sides.flatMap(({ photos }) => photos) : [];
};

export const photosIn = ({ blocks }: Paper): string[] =>
  blocks.flatMap((block) => photosOf(block).map(({ id }) => id));

/** How many are from the first day or from the last one, whichever has more. */
export const mostOnOneDay = ({ blocks }: Paper): number =>
  Math.max(
    ...[0, 1].map((day) =>
      blocks.reduce((sum, block) => {
        if (block.kind === 'sides') return sum + (block.sides[day]?.photos.length ?? 0);
        return block.kind === 'photos' ? sum + block.photos.length : sum;
      }, 0),
    ),
  );
