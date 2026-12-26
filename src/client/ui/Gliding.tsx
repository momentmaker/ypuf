import { type ReactNode, ViewTransition } from 'react';
import './gliding.css';

/** The same house on two pages. When someone goes from one to the other, it moves there instead of blinking. */
export function Gliding({ homeId, children }: { homeId: string; children: ReactNode }) {
  return (
    <ViewTransition name={`house-${homeId}`} share="gliding-house" default="none">
      {children}
    </ViewTransition>
  );
}
