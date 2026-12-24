import type { CSSProperties, ReactNode } from 'react';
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
  return (
    <div className={`scene ${className}`} style={style} data-sky>
      <Sky />
      <div className="ground" style={{ background: `linear-gradient(${light.ground.join(', ')})` }} />
      {children}
    </div>
  );
}

/** Text that stays readable on whatever color the sky is behind it. */
export function Words({ as: Tag = 'p', children }: { as?: 'h1' | 'p'; children: ReactNode }) {
  const ink = useSkyInk<HTMLHeadingElement & HTMLParagraphElement>();
  return <Tag ref={ink}>{children}</Tag>;
}
