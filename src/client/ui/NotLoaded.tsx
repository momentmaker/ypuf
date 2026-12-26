import { t } from '../../shared/translate.ts';
import type { ApiError } from '../api.ts';
import { refresh } from '../data.ts';
import { Problem } from './Field.tsx';
import './fold.css';

interface NotLoadedProps {
  reads: { error: ApiError | undefined }[];
}

/** Says so once when any of these failed. Without that, an empty answer looks like it still loads, and an old one like it's true now. */
export function NotLoaded({ reads }: NotLoadedProps) {
  const error = reads.find((read) => read.error !== undefined)?.error;
  if (!error) return null;
  return (
    <>
      <Problem error={error} />
      <p className="not-loaded">
        <button type="button" className="button quiet" onClick={() => void refresh()}>{t`Try again`}</button>
      </p>
    </>
  );
}
