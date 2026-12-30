import { type ReactNode, ViewTransition } from 'react';
import './gliding.css';

export const MAILBOX = 'mailbox';
/** The front door of a lease. */
export const doorOf = (leaseId: string): string => `door-${leaseId}`;

/** The same house or mailbox on two pages. When someone goes from one to the other, it moves there instead of blinking. */
export function Gliding({ id, children }: { id: string; children: ReactNode }) {
  return (
    <ViewTransition name={`gliding-${id}`} share="gliding" default="none">
      {children}
    </ViewTransition>
  );
}
