import { type ReactNode, useId } from 'react';
import type { ApiError } from '../api.ts';

interface FieldProps {
  label: string;
  hint?: string;
  className?: string;
  /** At the end of the line with the label, such as where it came from. */
  aside?: ReactNode;
  children: (ids: { id: string; 'aria-describedby': string | undefined }) => ReactNode;
}

export function Field({ label, hint, className = '', aside, children }: FieldProps) {
  const id = useId();
  const hintId = hint ? `${id}-hint` : undefined;
  const asideId = aside ? `${id}-aside` : undefined;
  const describedBy = [asideId, hintId].filter(Boolean).join(' ') || undefined;
  const words = <label htmlFor={id}>{label}</label>;
  return (
    <div className={`field ${className}`}>
      {aside ? (
        <div className="with-doubt">
          {words}
          <span id={asideId} className="field-aside">
            {aside}
          </span>
        </div>
      ) : (
        words
      )}
      {children({ id, 'aria-describedby': describedBy })}
      {hint && (
        <p className="hint" id={hintId}>
          {hint}
        </p>
      )}
    </div>
  );
}

export function Problem({ error }: { error: ApiError | null | undefined }) {
  if (!error) return null;
  return (
    <p className="problem" role="alert">
      {error.message}
    </p>
  );
}
