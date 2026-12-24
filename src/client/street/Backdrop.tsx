import type { CSSProperties, ReactNode, RefObject } from 'react';
import { Sky, useSkyInk } from './Sky.tsx';
import { useSky } from './SkyProvider.tsx';
import './street.css';

/** The whole screen as one evening, or morning, on the street. */
export function Backdrop({
  children,
  className = '',
  style,
}: {
  children: ReactNode;
  className?: string | undefined;
  style?: CSSProperties | undefined;
}) {
  const { light } = useSky();
  const ink = useSkyInk();
  return (
    <div className={`scene ${className}`} style={{ ...ink, ...style }} data-sky>
      <Sky />
      <div className="ground" style={{ background: `linear-gradient(${light.ground.join(', ')})` }} />
      {children}
    </div>
  );
}

interface SayProps {
  children: ReactNode;
  /** For a parent that needs to know how much room the words take. */
  ref?: RefObject<HTMLElement | null>;
  /** Reads changes aloud. */
  isLive?: boolean;
}

/** The words at the top of the sky. */
export function Say({ children, ref, isLive = false }: SayProps) {
  return (
    <section className="say on-sky" ref={ref} aria-live={isLive ? 'polite' : undefined}>
      {children}
    </section>
  );
}
