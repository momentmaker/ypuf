import { type IconName, PATHS } from './icon-paths.ts';

export function Icon({ name, size = 22 }: { name: IconName; size?: number }) {
  return (
    <svg
      className="icon"
      viewBox="0 0 24 24"
      width={size}
      height={size}
      fill="none"
      stroke="currentColor"
      strokeWidth={1.75}
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
    >
      <path d={PATHS[name]} />
    </svg>
  );
}

/** The street's sign that something needs the owner, small enough for a table. */
export function LitWindow() {
  return (
    <svg className="lit-window" viewBox="0 0 16 18" width={14} height={16} aria-hidden="true">
      <rect x={1} y={1} width={14} height={16} rx={1.5} fill="#ffc861" stroke="#8d5c25" strokeWidth={1.5} />
      <path d="M8 1v16M1 9h14" stroke="#8d5c25" strokeWidth={1.5} />
    </svg>
  );
}
