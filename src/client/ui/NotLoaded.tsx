import { t } from '../../shared/translate.ts';
import type { ApiError } from '../api.ts';
import { refresh } from '../data.ts';
import { Problem } from './Field.tsx';
import './fold.css';

interface NotLoadedProps {
  reads: { data: unknown; error: ApiError | undefined }[];
}

/** Says so once when any of these has nothing to show, because an empty answer looks like one that still loads. */
export function NotLoaded({ reads }: NotLoadedProps) {
  const failed = reads.find(({ data, error }) => data === undefined && error !== undefined);
  if (!failed) return null;
  return (
    <>
      <Problem error={failed.error} />
      <p className="not-loaded">
        <button type="button" className="button quiet" onClick={() => void refresh()}>{t`Try again`}</button>
      </p>
    </>
  );
}
