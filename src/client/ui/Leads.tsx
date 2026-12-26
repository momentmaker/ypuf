import type { ReactNode } from 'react';
import { Link } from 'react-router';
import { Icon } from './Icon.tsx';
import './fold.css';

interface LeadProps {
  to: string;
  title: string;
  /** What somebody would go there for. Null while that loads. */
  answer: string | null;
}

/** Leads to a page, and says its answer before anybody goes there. */
export function Lead({ to, title, answer }: LeadProps) {
  return (
    <li>
      <Link to={to} className="lead-on">
        <span className="lead-title">{title}</span>
        <span className="fold-answer">{answer}</span>
        <Icon name="forward" size={18} />
      </Link>
    </li>
  );
}

export const Leads = ({ children }: { children: ReactNode }) => <ul className="folds leads">{children}</ul>;
