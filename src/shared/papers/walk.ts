import { inEnglish } from '../own-papers.ts';
import type { Block, Paper, PaperPhoto } from './paper.ts';

export interface WalkedRoom {
  room: string;
  note: string | null;
  photos: PaperPhoto[];
}

interface Walk {
  address: string;
  tenants: string[];
  landlord: string;
  startsOn: string;
  rooms: WalkedRoom[];
}

const roomBlocks = ({ room, note, photos }: WalkedRoom): Block[] => [
  { kind: 'heading', text: room },
  ...(note === null ? [] : [{ kind: 'text' as const, text: note }]),
  ...(photos.length === 0 ? [] : [{ kind: 'photos' as const, room, photos }]),
];

/** What each room looks like when the tenants move in. Short, because the photos say it. */
export function walkPaper({ address, tenants, landlord, startsOn, rooms }: Walk): Paper {
  const days = new Set(rooms.flatMap(({ photos }) => photos.map(({ words }) => words)));
  const [day] = days;
  // The same day under every photo would only be something more to read.
  const shared = days.size === 1 && day !== undefined ? day : null;
  const withDays = ({ photos, ...room }: WalkedRoom): WalkedRoom => ({
    ...room,
    photos: photos.map(({ id, words }) => ({ id, words: shared === null ? words : '' })),
  });
  return {
    title: 'Move-in condition',
    blocks: [
      {
        kind: 'facts',
        rows: [
          ['The home', address],
          ['First day', inEnglish(startsOn)],
          ...(shared === null ? [] : [['Photos', shared] satisfies [string, string]]),
        ],
      },
      {
        kind: 'text',
        text: 'This is what the home looks like when Tenant moves in. Everyone who signs agrees, together with what Tenant adds.',
      },
      ...rooms.map(withDays).flatMap(roomBlocks),
      {
        kind: 'signatures',
        people: [...tenants.map((name) => ({ name, role: 'Tenant' })), { name: landlord, role: 'Landlord' }],
      },
    ],
  };
}

export const photosIn = ({ blocks }: Paper): string[] =>
  blocks.flatMap((block) => (block.kind === 'photos' ? block.photos.map(({ id }) => id) : []));
