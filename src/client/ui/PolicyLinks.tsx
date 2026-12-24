import { Link } from 'react-router';
import { useSite } from '../site.tsx';
import './policy-links.css';

/** Nothing when nobody answers for this install, because the pages would have nobody to name. */
export function PolicyLinks({ className = '' }: { className?: string }) {
  if (!useSite()?.runBy) return null;
  return (
    <p className={`policy-links ${className}`}>
      <Link to="/privacy">Privacy</Link> <Link to="/terms">Terms</Link>
    </p>
  );
}

/** Shown where someone signs in, since that's when they agree. */
export function Agreement({ by }: { by: string }) {
  if (!useSite()?.runBy) return null;
  return (
    <p className="agreement">
      By {by}, you agree to the <Link to="/terms">terms</Link>. See how we handle{' '}
      <Link to="/privacy">privacy</Link>.
    </p>
  );
}
