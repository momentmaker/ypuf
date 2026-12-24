import type { ReactNode } from 'react';

interface SectionProps {
  title: string;
  id?: string;
  className?: string;
  action?: ReactNode;
  children: ReactNode;
}

export function Section({ title, id, className = '', action, children }: SectionProps) {
  return (
    <section id={id} className={`section ${className}`}>
      <div className="section-head">
        <h2>{title}</h2>
        {action}
      </div>
      {children}
    </section>
  );
}
