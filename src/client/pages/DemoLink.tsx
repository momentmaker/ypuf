import type { MouseEvent, ReactNode } from 'react';
import { Link } from 'react-router';
import { DEMO_URL } from '../../shared/demo.ts';
import type { ApiError } from '../api.ts';

export interface Door {
  isDemo: boolean;
  isOpeningSoon: boolean;
  /** Where the visitor was headed when they landed here. */
  next: string;
  go: (to: string) => void;
  isBusy: boolean;
  error: ApiError | null;
}

/** Leads into the demo. Opens it first when this visitor hasn't yet. */
export function DemoLink({ door, to, children }: { door: Door; to: string; children: ReactNode }) {
  if (!door.isDemo) return <a href={DEMO_URL + to}>{children}</a>;
  const open = (event: MouseEvent) => {
    if (event.metaKey || event.ctrlKey || event.shiftKey) return;
    event.preventDefault();
    if (!door.isBusy) door.go(to);
  };
  return (
    <Link to={to} onClick={open}>
      {children}
    </Link>
  );
}
