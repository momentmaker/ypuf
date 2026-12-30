import { Front } from './scenes.tsx';

const NOBODY = { filter: 'grayscale(1)', opacity: 0.55 };

/** One front door in a list. Gray while nobody lives behind it. */
export function DoorPicture({ nth, isLit = false }: { nth: number | null; isLit?: boolean }) {
  return (
    <svg viewBox="-17 -84 84 84" style={nth === null ? NOBODY : undefined} aria-hidden="true">
      <Front nth={nth ?? 0} isLit={isLit} isOnPage />
    </svg>
  );
}
